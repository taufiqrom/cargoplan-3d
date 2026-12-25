use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use crate::ems::{decode_ems, order_for_loading, DecodeResult, UnplacedReason};
use crate::models::{
    orientation_variants, BoxUnit, ItemInput, OptimizeMode, OptimizeRequest, OptimizeResponse,
    Placement, PlacedBox, UnplacedSummary,
};

struct XorShift64 {
    state: u64,
}

impl XorShift64 {
    fn new(seed: u64) -> Self {
        Self { state: if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed } }
    }

    #[inline]
    fn next_u64(&mut self) -> u64 {
        let mut x = self.state;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.state = x;
        x
    }

    #[inline]
    fn next_f64(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / ((1u64 << 53) as f64)
    }
}

fn expand_units(items: &[ItemInput]) -> Vec<BoxUnit> {
    let mut units = Vec::new();
    for (item_idx, item) in items.iter().enumerate() {
        let orient = orientation_variants(item);
        let volume_mm3 = item.length_mm as u128 * item.width_mm as u128 * item.height_mm as u128;
        for _ in 0..item.qty {
            units.push(BoxUnit {
                item_idx,
                weight_g: item.weight_g,
                volume_mm3,
                priority: item.priority,
                stackable: item.stackable,
                fragile: item.fragile,
                max_stack_load_g: item.max_stack_load_g,
                orientations: orient.clone(),
            });
        }
    }
    units
}

/// Builds a unit sequence grouped by SKU (`item_idx`) so identical products are
/// placed consecutively as cohesive blocks.
fn order_from_sku_keys(
    items: &[ItemInput],
    units: &[BoxUnit],
    sku_order_keys: &[f64],
    sku_orient_keys: &[f64],
) -> (Vec<usize>, Vec<f64>) {
    let mut indices: Vec<usize> = (0..units.len()).collect();
    indices.sort_by(|&a, &b| {
        let ia = units[a].item_idx;
        let ib = units[b].item_idx;
        units[a]
            .priority
            .cmp(&units[b].priority)
            .then_with(|| {
                // Keep non-fragile SKUs before fragile SKUs within the same priority tier.
                items[ia].fragile.cmp(&items[ib].fragile)
            })
            .then_with(|| {
                sku_order_keys[ia]
                    .partial_cmp(&sku_order_keys[ib])
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| ia.cmp(&ib))
    });

    let unit_orient_genes: Vec<f64> = units.iter().map(|u| sku_orient_keys[u.item_idx]).collect();
    (indices, unit_orient_genes)
}

fn heuristic_sku_chromosome(items: &[ItemInput], variant: usize) -> Vec<f64> {
    let m = items.len();
    let mut ranked: Vec<usize> = (0..m).collect();
    match variant {
        // Largest total SKU volume first (anchors big homogeneous blocks at the inner wall).
        0 => ranked.sort_by(|&a, &b| {
            let va = items[a].length_mm as u128
                * items[a].width_mm as u128
                * items[a].height_mm as u128
                * items[a].qty as u128;
            let vb = items[b].length_mm as u128
                * items[b].width_mm as u128
                * items[b].height_mm as u128
                * items[b].qty as u128;
            items[a].fragile.cmp(&items[b].fragile).then_with(|| vb.cmp(&va))
        }),
        // Stackable first, heaviest unit weight first.
        1 => ranked.sort_by(|&a, &b| {
            items[b]
                .stackable
                .cmp(&items[a].stackable)
                .then_with(|| items[b].weight_g.cmp(&items[a].weight_g))
        }),
        // Largest base footprint first.
        _ => ranked.sort_by(|&a, &b| {
            let area_a = items[a].length_mm as u128 * items[a].width_mm as u128;
            let area_b = items[b].length_mm as u128 * items[b].width_mm as u128;
            area_b.cmp(&area_a)
        }),
    }

    let mut genes = vec![0.0; 2 * m];
    let denom = m.max(1) as f64;
    for (rank, &item_idx) in ranked.iter().enumerate() {
        genes[item_idx] = (rank as f64 + 0.5) / denom;
    }
    genes
}

fn fitness_key(res: &DecodeResult) -> (u128, usize, u32, u64) {
    (
        res.total_volume_mm3,
        res.placed.len(),
        res.same_sku_contacts,
        res.total_weight_g,
    )
}

fn build_placements(
    req: &OptimizeRequest,
    ordered: &[PlacedBox],
) -> Vec<Placement> {
    let cont_l = req.container.length_mm.max(1) as f64;
    let cont_w = req.container.width_mm.max(1) as f64;

    ordered
        .iter()
        .enumerate()
        .map(|(idx, p)| {
            let item = &req.items[p.item_idx];
            let center_x = (p.x as f64 + p.l as f64 / 2.0) / cont_l;
            let depth_zone = if center_x < 0.34 {
                "Depan (Dinding Dalam)"
            } else if center_x < 0.67 {
                "Tengah"
            } else {
                "Belakang (Dekat Pintu)"
            };

            let center_y = (p.y as f64 + p.w as f64 / 2.0) / cont_w;
            let side_position = if center_y < 0.34 {
                "Kiri"
            } else if center_y < 0.67 {
                "Tengah"
            } else {
                "Kanan"
            };

            let layer_index = if p.z == 0 {
                1
            } else {
                // Approximate layer by distinct lower vertical tiers supporting this X/Y footprint.
                let mut tier_heights: Vec<u32> = ordered
                    .iter()
                    .filter(|other| {
                        other.z < p.z
                            && other.x < p.x + p.l
                            && other.x + other.l > p.x
                            && other.y < p.y + p.w
                            && other.y + other.w > p.y
                    })
                    .map(|other| other.z)
                    .collect();
                tier_heights.sort_unstable();
                tier_heights.dedup();
                tier_heights.len() + 1
            };

            let rot_note = if p.rotated {
                "Putar 3D sesuai dimensi penataan"
            } else {
                "Orientasi standar"
            };
            let fragile_note = if item.fragile {
                " [RAPUH: jangan ditindih]"
            } else {
                ""
            };
            let operator_instruction = format!(
                "Taruh di zona {}, sisi {}, lapis {} (X={} cm, Y={} cm, Z={} cm). {}{}.",
                depth_zone,
                side_position,
                layer_index,
                p.x / 10,
                p.y / 10,
                p.z / 10,
                rot_note,
                fragile_note
            );

            Placement {
                load_order: idx + 1,
                item_id: item.item_id.clone(),
                sku: item.sku.clone(),
                name: item.name.clone(),
                x_mm: p.x,
                y_mm: p.y,
                z_mm: p.z,
                l_mm: p.l,
                w_mm: p.w,
                h_mm: p.h,
                rotated: p.rotated,
                depth_zone: depth_zone.to_string(),
                side_position: side_position.to_string(),
                layer_index,
                operator_instruction,
            }
        })
        .collect()
}

fn summarize_unplaced(
    req: &OptimizeRequest,
    units: &[BoxUnit],
    unplaced_units: &[(usize, UnplacedReason)],
) -> Vec<UnplacedSummary> {
    let mut map: BTreeMap<usize, (u32, u32, u32, u32)> = BTreeMap::new();
    for &(u_idx, reason) in unplaced_units {
        let item_idx = units[u_idx].item_idx;
        let entry = map.entry(item_idx).or_insert((0, 0, 0, 0));
        entry.0 += 1;
        match reason {
            UnplacedReason::ExceedsContainerDim => entry.1 += 1,
            UnplacedReason::ExceedsMaxWeight => entry.2 += 1,
            UnplacedReason::NoSpaceOrSupport => entry.3 += 1,
        }
    }

    map.into_iter()
        .map(|(item_idx, (total, dim_fail, weight_fail, space_fail))| {
            let item = &req.items[item_idx];
            let mut reasons = Vec::new();
            if dim_fail > 0 {
                reasons.push(format!("{} unit melebihi dimensi dalam kontainer", dim_fail));
            }
            if weight_fail > 0 {
                reasons.push(format!("{} unit melebihi batas berat kontainer", weight_fail));
            }
            if space_fail > 0 {
                reasons.push(format!(
                    "{} unit tidak cukup ruang kosong atau support area < 65% / terhalang aturan tumpuk",
                    space_fail
                ));
            }
            UnplacedSummary {
                item_id: item.item_id.clone(),
                sku: item.sku.clone(),
                name: item.name.clone(),
                qty_unplaced: total,
                reason: reasons.join("; "),
            }
        })
        .collect()
}

pub fn optimize_container(req: &OptimizeRequest) -> OptimizeResponse {
    let start = Instant::now();
    let default_ms = match req.mode {
        OptimizeMode::Fast => 2_000,
        OptimizeMode::Max => 18_000,
    };
    let time_limit_ms = req.time_limit_ms.unwrap_or(default_ms).clamp(200, 30_000);
    let deadline = start + Duration::from_millis(time_limit_ms);

    let units = expand_units(&req.items);
    let n = units.len();
    let container_volume_mm3 = req.container.length_mm as u128
        * req.container.width_mm as u128
        * req.container.height_mm as u128;

    if n == 0 || container_volume_mm3 == 0 {
        return OptimizeResponse {
            volume_utilization_pct: 0.0,
            weight_utilization_pct: 0.0,
            total_volume_loaded_mm3: 0,
            container_volume_mm3,
            total_weight_loaded_g: 0,
            total_units_loaded: 0,
            total_units_unplaced: 0,
            calculation_time_ms: start.elapsed().as_millis() as u64,
            generations_run: 0,
            placements: Vec::new(),
            unplaced: Vec::new(),
        };
    }

    let m = req.items.len();
    let chrom_len = 2 * m;

    let pop_size = match req.mode {
        OptimizeMode::Fast => 18usize,
        OptimizeMode::Max => 36usize,
    };
    let elite_count = (pop_size as f64 * 0.22).ceil() as usize;
    let mutant_count = (pop_size as f64 * 0.17).ceil() as usize;
    let rho_elite = 0.70_f64;

    let mut rng = XorShift64::new(req.seed.unwrap_or(0xCA90_3D00_2026_1224));

    // Seed initial population with SKU-grouped heuristics + random individuals.
    let mut population: Vec<Vec<f64>> = Vec::with_capacity(pop_size);
    for variant in 0..3.min(pop_size) {
        population.push(heuristic_sku_chromosome(&req.items, variant));
    }
    while population.len() < pop_size {
        let g: Vec<f64> = (0..chrom_len).map(|_| rng.next_f64()).collect();
        population.push(g);
    }

    let mut best_result: Option<DecodeResult> = None;
    let mut best_score = (0u128, 0usize, 0u32, 0u64);
    let mut generations_run: u32 = 0;

    // Evaluate at least 1 generation even for tight budgets.
    let max_generations: u32 = match req.mode {
        OptimizeMode::Fast => 80,
        OptimizeMode::Max => 400,
    };

    while generations_run < max_generations {
        if generations_run > 0 && Instant::now() >= deadline {
            break;
        }
        generations_run += 1;

        let mut scored: Vec<(usize, (u128, usize, u32, u64))> = Vec::with_capacity(population.len());
        for (idx, chrom) in population.iter().enumerate() {
            if generations_run > 1 && idx > 0 && Instant::now() >= deadline {
                break;
            }
            let (order, unit_orient_genes) =
                order_from_sku_keys(&req.items, &units, &chrom[..m], &chrom[m..]);
            let res = decode_ems(&req.container, &units, &order, &unit_orient_genes);
            let score = fitness_key(&res);
            if best_result.is_none() || score > best_score {
                best_score = score;
                best_result = Some(res);
            }
            scored.push((idx, score));
        }

        // In Fast mode we stop early only if all units fit; in Max mode we keep evolving
        // briefly to maximize same-SKU grouping contact score.
        if req.mode == OptimizeMode::Fast {
            if let Some(ref br) = best_result {
                if br.placed.len() == n && generations_run >= 6 {
                    break;
                }
            }
        }

        if Instant::now() >= deadline || scored.len() < 2 {
            break;
        }

        scored.sort_by(|a, b| b.1.cmp(&a.1));
        let elite_actual = elite_count.min(scored.len());
        let mut next_pop: Vec<Vec<f64>> = Vec::with_capacity(pop_size);

        // 1. Keep elites unchanged.
        for &(idx, _) in scored.iter().take(elite_actual) {
            next_pop.push(population[idx].clone());
        }

        // 2. Introduce mutants for exploration.
        for _ in 0..mutant_count {
            if next_pop.len() >= pop_size {
                break;
            }
            next_pop.push((0..chrom_len).map(|_| rng.next_f64()).collect());
        }

        // 3. Biased crossover between an elite and a non-elite individual.
        let non_elite_start = elite_actual.min(scored.len() - 1);
        while next_pop.len() < pop_size {
            let e_idx = scored[(rng.next_u64() as usize) % elite_actual].0;
            let span = scored.len() - non_elite_start;
            let ne_idx = scored[non_elite_start + ((rng.next_u64() as usize) % span.max(1))].0;
            let mut child = vec![0.0; chrom_len];
            for g in 0..chrom_len {
                child[g] = if rng.next_f64() < rho_elite {
                    population[e_idx][g]
                } else {
                    population[ne_idx][g]
                };
            }
            next_pop.push(child);
        }

        population = next_pop;
    }

    let best = best_result.expect("at least one chromosome evaluated");
    let ordered = order_for_loading(best.placed);
    let placements = build_placements(req, &ordered);
    let unplaced = summarize_unplaced(req, &units, &best.unplaced_units);

    let volume_utilization_pct =
        ((best.total_volume_mm3 as f64 / container_volume_mm3 as f64) * 10000.0).round() / 100.0;
    let weight_utilization_pct = if req.container.max_weight_g > 0 {
        ((best.total_weight_g as f64 / req.container.max_weight_g as f64) * 10000.0).round() / 100.0
    } else {
        0.0
    };

    OptimizeResponse {
        volume_utilization_pct,
        weight_utilization_pct,
        total_volume_loaded_mm3: best.total_volume_mm3,
        container_volume_mm3,
        total_weight_loaded_g: best.total_weight_g,
        total_units_loaded: placements.len(),
        total_units_unplaced: best.unplaced_units.len(),
        calculation_time_ms: start.elapsed().as_millis() as u64,
        generations_run,
        placements,
        unplaced,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ems::{boxes_overlap, prune_spaces, split_space_ems, validate_support};
    use crate::models::{ContainerInput, Space};

    fn std_container() -> ContainerInput {
        ContainerInput {
            length_mm: 5900,
            width_mm: 2350,
            height_mm: 2390,
            max_weight_g: 28_000_000,
        }
    }

    #[test]
    fn orientations_respect_rotatable_flag() {
        let rotatable = ItemInput {
            item_id: "1".into(),
            sku: "A".into(),
            name: "Box".into(),
            length_mm: 500,
            width_mm: 400,
            height_mm: 300,
            weight_g: 10_000,
            qty: 1,
            priority: 1,
            stackable: true,
            rotatable: true,
            fragile: false,
            max_stack_load_g: 0,
        };
        assert_eq!(orientation_variants(&rotatable).len(), 6);

        let fixed = ItemInput { rotatable: false, ..rotatable };
        assert_eq!(orientation_variants(&fixed).len(), 1);
    }

    #[test]
    fn ems_splits_into_six_subspaces_and_prunes_subsets() {
        let space = Space { x: 0, y: 0, z: 0, dx: 1000, dy: 1000, dz: 1000 };
        let subs = split_space_ems(&space, 200, 200, 200, 300, 300, 300);
        assert_eq!(subs.len(), 6);

        let pruned = prune_spaces(
            vec![
                Space { x: 0, y: 0, z: 0, dx: 1000, dy: 1000, dz: 1000 },
                Space { x: 100, y: 100, z: 100, dx: 200, dy: 200, dz: 200 },
            ],
            50,
        );
        assert_eq!(pruned.len(), 1);
    }

    #[test]
    fn support_validation_enforces_65_pct_fragile_and_max_load() {
        let base_ok = PlacedBox {
            item_idx: 0,
            x: 0,
            y: 0,
            z: 0,
            l: 1000,
            w: 1000,
            h: 500,
            rotated: false,
            stackable: true,
            fragile: false,
            max_stack_load_g: 50_000,
            carried_load_g: 0,
        };
        // 700x1000 overlap on 1000x1000 = 70% >= 65%
        assert!(validate_support(300, 0, 500, 1000, 1000, 30_000, &[base_ok]).is_some());
        // 600x1000 overlap on 1000x1000 = 60% < 65%
        assert!(validate_support(400, 0, 500, 1000, 1000, 30_000, &[base_ok]).is_none());
        // Over max stack load (60kg > 50kg)
        assert!(validate_support(0, 0, 500, 1000, 1000, 60_000, &[base_ok]).is_none());

        let fragile_base = PlacedBox { fragile: true, ..base_ok };
        assert!(validate_support(0, 0, 500, 1000, 1000, 10_000, &[fragile_base]).is_none());
    }

    #[test]
    fn brkga_packs_heterogeneous_cargo_without_overlap_or_oob() {
        let req = OptimizeRequest {
            container: std_container(),
            items: vec![
                ItemInput {
                    item_id: "pal".into(),
                    sku: "PAL-01".into(),
                    name: "Palet HVS".into(),
                    length_mm: 1200,
                    width_mm: 1000,
                    height_mm: 900,
                    weight_g: 420_000,
                    qty: 6,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 500_000,
                },
                ItemInput {
                    item_id: "ac".into(),
                    sku: "AC-01".into(),
                    name: "AC Split".into(),
                    length_mm: 850,
                    width_mm: 350,
                    height_mm: 650,
                    weight_g: 28_000,
                    qty: 12,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 150_000,
                },
                ItemInput {
                    item_id: "frag".into(),
                    sku: "BRG-01".into(),
                    name: "Gelas Kaca".into(),
                    length_mm: 450,
                    width_mm: 350,
                    height_mm: 300,
                    weight_g: 12_000,
                    qty: 16,
                    priority: 1,
                    stackable: false,
                    rotatable: true,
                    fragile: true,
                    max_stack_load_g: 0,
                },
            ],
            mode: OptimizeMode::Fast,
            time_limit_ms: Some(1_000),
            seed: Some(42),
        };

        let resp = optimize_container(&req);
        assert_eq!(resp.total_units_loaded, 34);
        assert_eq!(resp.total_units_unplaced, 0);
        assert!(resp.volume_utilization_pct > 0.0);

        let boxes: Vec<PlacedBox> = resp
            .placements
            .iter()
            .map(|p| PlacedBox {
                item_idx: 0,
                x: p.x_mm,
                y: p.y_mm,
                z: p.z_mm,
                l: p.l_mm,
                w: p.w_mm,
                h: p.h_mm,
                rotated: p.rotated,
                stackable: true,
                fragile: false,
                max_stack_load_g: 0,
                carried_load_g: 0,
            })
            .collect();

        for (i, b) in boxes.iter().enumerate() {
            assert!(b.x + b.l <= req.container.length_mm);
            assert!(b.y + b.w <= req.container.width_mm);
            assert!(b.z + b.h <= req.container.height_mm);
            for c in boxes.iter().skip(i + 1) {
                assert!(!boxes_overlap(b, c), "boxes overlapped: {:?} vs {:?}", b, c);
            }
        }
    }

    #[test]
    fn reports_unplaced_weight_and_dimension_reasons() {
        let req = OptimizeRequest {
            container: ContainerInput {
                length_mm: 1000,
                width_mm: 1000,
                height_mm: 1000,
                max_weight_g: 50_000,
            },
            items: vec![
                ItemInput {
                    item_id: "big".into(),
                    sku: "BIG".into(),
                    name: "Terlalu Besar".into(),
                    length_mm: 1500,
                    width_mm: 500,
                    height_mm: 500,
                    weight_g: 10_000,
                    qty: 1,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 0,
                },
                ItemInput {
                    item_id: "heavy".into(),
                    sku: "HVY".into(),
                    name: "Terlalu Berat".into(),
                    length_mm: 500,
                    width_mm: 500,
                    height_mm: 500,
                    weight_g: 60_000,
                    qty: 1,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 0,
                },
            ],
            mode: OptimizeMode::Fast,
            time_limit_ms: Some(300),
            seed: Some(7),
        };
        let resp = optimize_container(&req);
        assert_eq!(resp.total_units_loaded, 0);
        assert_eq!(resp.total_units_unplaced, 2);
        assert!(resp.unplaced.iter().any(|u| u.sku == "BIG" && u.reason.contains("dimensi")));
        assert!(resp.unplaced.iter().any(|u| u.sku == "HVY" && u.reason.contains("berat")));
    }

    #[test]
    fn loading_order_finishes_inner_zone_before_door() {
        let base_inner = PlacedBox {
            item_idx: 1,
            x: 0,
            y: 0,
            z: 0,
            l: 1000,
            w: 1000,
            h: 500,
            rotated: false,
            stackable: true,
            fragile: false,
            max_stack_load_g: 0,
            carried_load_g: 0,
        };
        let base_mid = PlacedBox {
            item_idx: 2,
            x: 1000,
            y: 0,
            z: 0,
            l: 1000,
            w: 1000,
            h: 500,
            rotated: false,
            stackable: true,
            fragile: false,
            max_stack_load_g: 0,
            carried_load_g: 0,
        };
        // Bridges inner (x=0..1000) and mid (x=1000..2000) at height z=500.
        let bridge_top = PlacedBox {
            item_idx: 3,
            x: 200,
            y: 0,
            z: 500,
            l: 1000,
            w: 1000,
            h: 500,
            rotated: false,
            stackable: true,
            fragile: false,
            max_stack_load_g: 0,
            carried_load_g: 0,
        };
        // Floor box near the rear door (x=4500). Must be loaded LAST.
        let door_box = PlacedBox {
            item_idx: 4,
            x: 4500,
            y: 0,
            z: 0,
            l: 1000,
            w: 1000,
            h: 500,
            rotated: false,
            stackable: true,
            fragile: false,
            max_stack_load_g: 0,
            carried_load_g: 0,
        };

        let ordered = order_for_loading(vec![door_box, bridge_top, base_mid, base_inner]);
        let seq: Vec<usize> = ordered.iter().map(|b| b.item_idx).collect();
        // Inner base (1) -> Mid base (2) -> Bridge top (3) -> Door box (4)
        assert_eq!(seq, vec![1, 2, 3, 4]);
    }

    #[test]
    fn groups_same_sku_together_in_cohesive_blocks() {
        let req = OptimizeRequest {
            container: std_container(),
            items: vec![
                ItemInput {
                    item_id: "a".into(),
                    sku: "SKU-A".into(),
                    name: "Karton A".into(),
                    length_mm: 600,
                    width_mm: 400,
                    height_mm: 400,
                    weight_g: 15_000,
                    qty: 8,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 200_000,
                },
                ItemInput {
                    item_id: "b".into(),
                    sku: "SKU-B".into(),
                    name: "Karton B".into(),
                    length_mm: 500,
                    width_mm: 500,
                    height_mm: 450,
                    weight_g: 20_000,
                    qty: 8,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 200_000,
                },
                ItemInput {
                    item_id: "c".into(),
                    sku: "SKU-C".into(),
                    name: "Karton C".into(),
                    length_mm: 400,
                    width_mm: 350,
                    height_mm: 300,
                    weight_g: 10_000,
                    qty: 8,
                    priority: 1,
                    stackable: true,
                    rotatable: true,
                    fragile: false,
                    max_stack_load_g: 200_000,
                },
            ],
            mode: OptimizeMode::Fast,
            time_limit_ms: Some(800),
            seed: Some(99),
        };

        let resp = optimize_container(&req);
        assert_eq!(resp.total_units_loaded, 24);
        assert_eq!(resp.total_units_unplaced, 0);

        // Verify every SKU keeps uniform dimensions (same orientation across the whole block)
        // and has direct face-to-face contact with its siblings.
        for sku in ["SKU-A", "SKU-B", "SKU-C"] {
            let group: Vec<&Placement> = resp.placements.iter().filter(|p| p.sku == sku).collect();
            assert_eq!(group.len(), 8);
            let first = group[0];
            assert!(
                group.iter().all(|p| p.l_mm == first.l_mm && p.w_mm == first.w_mm && p.h_mm == first.h_mm),
                "SKU {} should share uniform orientation",
                sku
            );
            let touching_count = group
                .iter()
                .filter(|a| {
                    group.iter().any(|b| {
                        a.load_order != b.load_order
                            && ((a.x_mm + a.l_mm == b.x_mm || b.x_mm + b.l_mm == a.x_mm)
                                && a.y_mm < b.y_mm + b.w_mm
                                && a.y_mm + a.w_mm > b.y_mm
                                && a.z_mm < b.z_mm + b.h_mm
                                && a.z_mm + a.h_mm > b.z_mm
                                || (a.y_mm + a.w_mm == b.y_mm || b.y_mm + b.w_mm == a.y_mm)
                                    && a.x_mm < b.x_mm + b.l_mm
                                    && a.x_mm + a.l_mm > b.x_mm
                                    && a.z_mm < b.z_mm + b.h_mm
                                    && a.z_mm + a.h_mm > b.z_mm
                                || (a.z_mm + a.h_mm == b.z_mm || b.z_mm + b.h_mm == a.z_mm)
                                    && a.x_mm < b.x_mm + b.l_mm
                                    && a.x_mm + a.l_mm > b.x_mm
                                    && a.y_mm < b.y_mm + b.w_mm
                                    && a.y_mm + a.w_mm > b.y_mm)
                    })
                })
                .count();
            assert_eq!(touching_count, 8, "SKU {} units should form a cohesive touching block", sku);
        }
    }
}
