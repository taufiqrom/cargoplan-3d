use crate::models::{BoxUnit, ContainerInput, Orientation, PlacedBox, Space};

const MIN_SUPPORT_PCT: u128 = 65;
const MAX_ACTIVE_SPACES: usize = 512;

#[derive(Debug, Clone)]
pub struct DecodeResult {
    pub placed: Vec<PlacedBox>,
    pub unplaced_units: Vec<(usize, UnplacedReason)>,
    pub total_volume_mm3: u128,
    pub total_weight_g: u64,
    pub same_sku_contacts: u32,
}

#[inline]
fn faces_touch_or_stack(
    x: u32,
    y: u32,
    z: u32,
    l: u32,
    w: u32,
    h: u32,
    p: &PlacedBox,
) -> bool {
    let overlap_x = x < p.x + p.l && x + l > p.x;
    let overlap_y = y < p.y + p.w && y + w > p.y;
    let overlap_z = z < p.z + p.h && z + h > p.z;

    let touch_x = (x + l == p.x || p.x + p.l == x) && overlap_y && overlap_z;
    let touch_y = (y + w == p.y || p.y + p.w == y) && overlap_x && overlap_z;
    let touch_z = (z == p.z + p.h || p.z == z + h) && overlap_x && overlap_y;
    touch_x || touch_y || touch_z
}

/// Evaluates how well placing `unit` at `(x, y, z)` with `orient` groups with
/// already-placed units of the same SKU.
/// Lower rank is better:
/// - 0: touches same SKU with identical (l, w, h) orientation
/// - 1: touches same SKU with different orientation
/// - 2: no direct contact with same SKU
fn same_sku_contact_rank(
    x: u32,
    y: u32,
    z: u32,
    orient: Orientation,
    item_idx: usize,
    placed: &[PlacedBox],
) -> u8 {
    let mut best_rank: u8 = 2;
    for p in placed {
        if p.item_idx != item_idx {
            continue;
        }
        if faces_touch_or_stack(x, y, z, orient.l, orient.w, orient.h, p) {
            if p.l == orient.l && p.w == orient.w && p.h == orient.h {
                return 0;
            }
            best_rank = 1;
        }
    }
    best_rank
}

/// Counts total touching pairs among identical SKUs (used as a tie-breaker in BRKGA).
pub fn count_same_sku_contacts(placed: &[PlacedBox]) -> u32 {
    let mut contacts: u32 = 0;
    for i in 0..placed.len() {
        let a = &placed[i];
        for b in placed.iter().skip(i + 1) {
            if a.item_idx == b.item_idx
                && faces_touch_or_stack(a.x, a.y, a.z, a.l, a.w, a.h, b)
            {
                contacts += 1;
            }
        }
    }
    contacts
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnplacedReason {
    ExceedsContainerDim,
    ExceedsMaxWeight,
    NoSpaceOrSupport,
}

#[cfg(test)]
#[inline]
pub fn boxes_overlap(a: &PlacedBox, b: &PlacedBox) -> bool {
    a.x < b.x + b.l
        && a.x + a.l > b.x
        && a.y < b.y + b.w
        && a.y + a.w > b.y
        && a.z < b.z + b.h
        && a.z + a.h > b.z
}

#[inline]
fn rect_overlap_area(ax: u32, ay: u32, al: u32, aw: u32, bx: u32, by: u32, bl: u32, bw: u32) -> u128 {
    let x1 = ax.max(bx);
    let x2 = (ax + al).min(bx + bl);
    let y1 = ay.max(by);
    let y2 = (ay + aw).min(by + bw);
    if x2 > x1 && y2 > y1 {
        (x2 - x1) as u128 * (y2 - y1) as u128
    } else {
        0
    }
}

/// Checks support area >= 65%, stackable/non-fragile supporting surfaces,
/// and proportional max stack load on direct supporting boxes.
/// Returns the list of (placed_index, additional_load_g) on success.
pub fn validate_support(
    x: u32,
    y: u32,
    z: u32,
    l: u32,
    w: u32,
    weight_g: u64,
    placed: &[PlacedBox],
) -> Option<Vec<(usize, u64)>> {
    if z == 0 {
        return Some(Vec::new());
    }
    let base_area = l as u128 * w as u128;
    if base_area == 0 {
        return None;
    }

    let mut supported_area: u128 = 0;
    let mut supports: Vec<(usize, u128)> = Vec::new();

    for (idx, p) in placed.iter().enumerate() {
        if p.z + p.h != z {
            continue;
        }
        let area = rect_overlap_area(x, y, l, w, p.x, p.y, p.l, p.w);
        if area == 0 {
            continue;
        }
        // Cannot place anything on fragile or non-stackable cargo.
        if !p.stackable || p.fragile {
            return None;
        }
        supported_area += area;
        supports.push((idx, area));
    }

    if supported_area * 100 < base_area * MIN_SUPPORT_PCT {
        return None;
    }

    let mut load_deltas = Vec::with_capacity(supports.len());
    for (idx, area) in supports {
        // Round up so load is never underestimated.
        let share_g = ((weight_g as u128 * area) + supported_area - 1) / supported_area;
        let share_g = share_g as u64;
        let p = &placed[idx];
        if p.max_stack_load_g > 0 && p.carried_load_g.saturating_add(share_g) > p.max_stack_load_g {
            return None;
        }
        load_deltas.push((idx, share_g));
    }
    Some(load_deltas)
}

/// Splits a maximal space against an intersecting placed box, producing up to 6 sub-spaces.
pub fn split_space_ems(space: &Space, px: u32, py: u32, pz: u32, pl: u32, pw: u32, ph: u32) -> Vec<Space> {
    let sx2 = space.x + space.dx;
    let sy2 = space.y + space.dy;
    let sz2 = space.z + space.dz;
    let bx2 = px + pl;
    let by2 = py + pw;
    let bz2 = pz + ph;

    // No positive-volume intersection: keep original space untouched.
    if px >= sx2 || bx2 <= space.x || py >= sy2 || by2 <= space.y || pz >= sz2 || bz2 <= space.z {
        return vec![*space];
    }

    let mut out = Vec::with_capacity(6);
    // 1. Back (smaller X)
    if px > space.x {
        out.push(Space { x: space.x, y: space.y, z: space.z, dx: px - space.x, dy: space.dy, dz: space.dz });
    }
    // 2. Front (larger X)
    if bx2 < sx2 {
        out.push(Space { x: bx2, y: space.y, z: space.z, dx: sx2 - bx2, dy: space.dy, dz: space.dz });
    }
    // 3. Left (smaller Y)
    if py > space.y {
        out.push(Space { x: space.x, y: space.y, z: space.z, dx: space.dx, dy: py - space.y, dz: space.dz });
    }
    // 4. Right (larger Y)
    if by2 < sy2 {
        out.push(Space { x: space.x, y: by2, z: space.z, dx: space.dx, dy: sy2 - by2, dz: space.dz });
    }
    // 5. Below (smaller Z)
    if pz > space.z {
        out.push(Space { x: space.x, y: space.y, z: space.z, dx: space.dx, dy: space.dy, dz: pz - space.z });
    }
    // 6. Above (larger Z)
    if bz2 < sz2 {
        out.push(Space { x: space.x, y: space.y, z: bz2, dx: space.dx, dy: space.dy, dz: sz2 - bz2 });
    }
    out
}

/// Removes spaces completely contained inside another space and caps list size.
pub fn prune_spaces(mut spaces: Vec<Space>, min_dim: u32) -> Vec<Space> {
    spaces.retain(|s| s.dx >= min_dim && s.dy >= min_dim && s.dz >= min_dim);
    // Sort descending by volume so larger spaces dominate smaller subsets early.
    spaces.sort_unstable_by(|a, b| b.volume().cmp(&a.volume()));

    let mut kept: Vec<Space> = Vec::with_capacity(spaces.len().min(MAX_ACTIVE_SPACES));
    'outer: for s in spaces {
        for k in &kept {
            if k.contains(&s) {
                continue 'outer;
            }
        }
        kept.push(s);
        if kept.len() >= MAX_ACTIVE_SPACES {
            break;
        }
    }
    kept
}

fn fits_in_container_any_orientation(unit: &BoxUnit, container: &ContainerInput) -> bool {
    unit.orientations
        .iter()
        .any(|o| o.l <= container.length_mm && o.w <= container.width_mm && o.h <= container.height_mm)
}

/// Decodes a SKU-grouped sequence into concrete 3D placements via EMS.
/// Pass 1 keeps identical SKUs in cohesive blocks with uniform orientation.
/// Pass 2 fills remaining small gaps with any leftover units that did not fit in pass 1.
pub fn decode_ems(
    container: &ContainerInput,
    units: &[BoxUnit],
    order: &[usize],
    orient_genes: &[f64],
) -> DecodeResult {
    let mut spaces = vec![Space {
        x: 0,
        y: 0,
        z: 0,
        dx: container.length_mm,
        dy: container.width_mm,
        dz: container.height_mm,
    }];

    let min_dim = units
        .iter()
        .flat_map(|u| u.orientations.iter())
        .map(|o| o.l.min(o.w).min(o.h))
        .min()
        .unwrap_or(1)
        .max(1);

    let mut placed: Vec<PlacedBox> = Vec::with_capacity(order.len());
    let mut unplaced_units: Vec<(usize, UnplacedReason)> = Vec::new();
    let mut deferred_units: Vec<usize> = Vec::new();
    let mut total_volume_mm3: u128 = 0;
    let mut total_weight_g: u64 = 0;

    // Remember the orientation chosen by the first placed box of each SKU so
    // subsequent units of the same SKU stack uniformly like a real pallet.
    let max_item_idx = units.iter().map(|u| u.item_idx).max().unwrap_or(0);
    let mut first_orient_by_sku: Vec<Option<(u32, u32, u32)>> = vec![None; max_item_idx + 1];

    let try_place = |unit_idx: usize,
                     strict_same_orient: bool,
                     spaces: &mut Vec<Space>,
                     placed: &mut Vec<PlacedBox>,
                     first_orient_by_sku: &mut [Option<(u32, u32, u32)>],
                     total_volume_mm3: &mut u128,
                     total_weight_g: &mut u64|
     -> bool {
        let unit = &units[unit_idx];
        let orient_count = unit.orientations.len();
        let pref_idx = ((orient_genes[unit_idx].clamp(0.0, 0.999_999)) * orient_count as f64) as usize;
        let preferred_dims = first_orient_by_sku[unit.item_idx];

        let mut best: Option<((u32, u8, u8, u32, u32, u32, u32, u32), Orientation, Space, Vec<(usize, u64)>)> =
            None;

        for space in spaces.iter() {
            for offset in 0..orient_count {
                let orient = unit.orientations[(pref_idx + offset) % orient_count];
                if strict_same_orient {
                    if let Some((pl, pw, ph)) = preferred_dims {
                        if orient.l != pl || orient.w != pw || orient.h != ph {
                            continue;
                        }
                    }
                }
                if !space.fits(orient.l, orient.w, orient.h) {
                    continue;
                }
                if let Some(deltas) = validate_support(
                    space.x,
                    space.y,
                    space.z,
                    orient.l,
                    orient.w,
                    unit.weight_g,
                    placed,
                ) {
                    let contact_rank = same_sku_contact_rank(
                        space.x,
                        space.y,
                        space.z,
                        orient,
                        unit.item_idx,
                        placed,
                    );
                    let orient_mismatch: u8 = match preferred_dims {
                        Some((pl, pw, ph)) if orient.l == pl && orient.w == pw && orient.h == ph => 0,
                        Some(_) => 1,
                        None => 0,
                    };
                    // Group within the same reachable depth band so we never skip
                    // an empty inner-wall zone just to cluster near the rear door.
                    let band = orient.l.max(400);
                    let depth_band = space.x / band;
                    let key = (
                        depth_band,
                        contact_rank,
                        orient_mismatch,
                        space.x,
                        space.z,
                        space.y,
                        (space.dy - orient.w).min(space.dx - orient.l),
                        offset as u32,
                    );
                    if best.as_ref().map_or(true, |(bk, _, _, _)| key < *bk) {
                        best = Some((key, orient, *space, deltas));
                    }
                }
            }
        }

        if let Some((_, orient, target_space, deltas)) = best {
            for (support_idx, share_g) in deltas {
                placed[support_idx].carried_load_g =
                    placed[support_idx].carried_load_g.saturating_add(share_g);
            }
            let new_box = PlacedBox {
                item_idx: unit.item_idx,
                x: target_space.x,
                y: target_space.y,
                z: target_space.z,
                l: orient.l,
                w: orient.w,
                h: orient.h,
                rotated: orient.rotated,
                stackable: unit.stackable,
                fragile: unit.fragile,
                max_stack_load_g: unit.max_stack_load_g,
                carried_load_g: 0,
            };

            if first_orient_by_sku[unit.item_idx].is_none() {
                first_orient_by_sku[unit.item_idx] = Some((orient.l, orient.w, orient.h));
            }

            let mut next_spaces = Vec::with_capacity(spaces.len() + 6);
            for s in spaces.iter() {
                next_spaces.extend(split_space_ems(
                    s,
                    new_box.x,
                    new_box.y,
                    new_box.z,
                    new_box.l,
                    new_box.w,
                    new_box.h,
                ));
            }
            *spaces = prune_spaces(next_spaces, min_dim);

            *total_volume_mm3 += unit.volume_mm3;
            *total_weight_g += unit.weight_g;
            placed.push(new_box);
            true
        } else {
            false
        }
    };

    // Pass 1: try keeping identical SKUs grouped with uniform orientation.
    for &unit_idx in order {
        let unit = &units[unit_idx];
        if !fits_in_container_any_orientation(unit, container) {
            unplaced_units.push((unit_idx, UnplacedReason::ExceedsContainerDim));
            continue;
        }
        if total_weight_g.saturating_add(unit.weight_g) > container.max_weight_g {
            unplaced_units.push((unit_idx, UnplacedReason::ExceedsMaxWeight));
            continue;
        }

        let placed_ok = try_place(
            unit_idx,
            true,
            &mut spaces,
            &mut placed,
            &mut first_orient_by_sku,
            &mut total_volume_mm3,
            &mut total_weight_g,
        );
        if !placed_ok {
            deferred_units.push(unit_idx);
        }
    }

    // Pass 2: fill leftover small spaces with remaining units using any valid orientation.
    for unit_idx in deferred_units {
        let unit = &units[unit_idx];
        if total_weight_g.saturating_add(unit.weight_g) > container.max_weight_g {
            unplaced_units.push((unit_idx, UnplacedReason::ExceedsMaxWeight));
            continue;
        }
        let placed_ok = try_place(
            unit_idx,
            false,
            &mut spaces,
            &mut placed,
            &mut first_orient_by_sku,
            &mut total_volume_mm3,
            &mut total_weight_g,
        );
        if !placed_ok {
            unplaced_units.push((unit_idx, UnplacedReason::NoSpaceOrSupport));
        }
    }

    let same_sku_contacts = count_same_sku_contacts(&placed);

    DecodeResult {
        placed,
        unplaced_units,
        total_volume_mm3,
        total_weight_g,
        same_sku_contacts,
    }
}

/// Orders placed boxes for field stuffing from the inner wall (X=0) toward the
/// rear doors (X=L), bottom-to-top, left-to-right.
/// Always restarts from index 0 after emitting a box so upper boxes in the inner
/// zone are loaded immediately once their supports are down, before advancing to
/// boxes closer to the door.
pub fn order_for_loading(mut placed: Vec<PlacedBox>) -> Vec<PlacedBox> {
    // Primary key: rear-most face approaching the door (`x + l`) vs start (`x`),
    // keeping each depth band completed before moving toward the rear doors.
    placed.sort_by_key(|p| (p.x, p.x + p.l, p.z, p.y));
    let n = placed.len();
    let mut emitted = vec![false; n];
    let mut ordered = Vec::with_capacity(n);

    while ordered.len() < n {
        let mut next_idx: Option<usize> = None;
        for i in 0..n {
            if emitted[i] {
                continue;
            }
            let p = &placed[i];
            let ready = if p.z == 0 {
                true
            } else {
                (0..n).all(|j| {
                    if emitted[j] || i == j {
                        return true;
                    }
                    let q = &placed[j];
                    !(q.z + q.h == p.z && rect_overlap_area(p.x, p.y, p.l, p.w, q.x, q.y, q.l, q.w) > 0)
                })
            };
            if ready {
                next_idx = Some(i);
                break;
            }
        }

        if let Some(i) = next_idx {
            emitted[i] = true;
            ordered.push(placed[i]);
        } else {
            // Fallback only if coordinates somehow form a cycle (should not happen).
            for i in 0..n {
                if !emitted[i] {
                    emitted[i] = true;
                    ordered.push(placed[i]);
                    break;
                }
            }
        }
    }
    ordered
}
