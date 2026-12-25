use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
pub struct ContainerInput {
    pub length_mm: u32,
    pub width_mm: u32,
    pub height_mm: u32,
    pub max_weight_g: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ItemInput {
    pub item_id: String,
    pub sku: String,
    pub name: String,
    pub length_mm: u32,
    pub width_mm: u32,
    pub height_mm: u32,
    pub weight_g: u64,
    pub qty: u32,
    #[serde(default = "default_priority")]
    pub priority: i32,
    #[serde(default = "default_true")]
    pub stackable: bool,
    #[serde(default = "default_true")]
    pub rotatable: bool,
    #[serde(default)]
    pub fragile: bool,
    #[serde(default)]
    pub max_stack_load_g: u64,
}

fn default_priority() -> i32 {
    1
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OptimizeMode {
    Fast,
    Max,
}

impl Default for OptimizeMode {
    fn default() -> Self {
        Self::Fast
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct OptimizeRequest {
    pub container: ContainerInput,
    pub items: Vec<ItemInput>,
    #[serde(default)]
    pub mode: OptimizeMode,
    #[serde(default)]
    pub time_limit_ms: Option<u64>,
    #[serde(default)]
    pub seed: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Placement {
    pub load_order: usize,
    pub item_id: String,
    pub sku: String,
    pub name: String,
    pub x_mm: u32,
    pub y_mm: u32,
    pub z_mm: u32,
    pub l_mm: u32,
    pub w_mm: u32,
    pub h_mm: u32,
    pub rotated: bool,
    pub depth_zone: String,
    pub side_position: String,
    pub layer_index: usize,
    pub operator_instruction: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UnplacedSummary {
    pub item_id: String,
    pub sku: String,
    pub name: String,
    pub qty_unplaced: u32,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct OptimizeResponse {
    pub volume_utilization_pct: f64,
    pub weight_utilization_pct: f64,
    pub total_volume_loaded_mm3: u128,
    pub container_volume_mm3: u128,
    pub total_weight_loaded_g: u64,
    pub total_units_loaded: usize,
    pub total_units_unplaced: usize,
    pub calculation_time_ms: u64,
    pub generations_run: u32,
    pub placements: Vec<Placement>,
    pub unplaced: Vec<UnplacedSummary>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Space {
    pub x: u32,
    pub y: u32,
    pub z: u32,
    pub dx: u32,
    pub dy: u32,
    pub dz: u32,
}

impl Space {
    #[inline]
    pub fn volume(&self) -> u128 {
        self.dx as u128 * self.dy as u128 * self.dz as u128
    }

    #[inline]
    pub fn contains(&self, other: &Space) -> bool {
        other.x >= self.x
            && other.y >= self.y
            && other.z >= self.z
            && other.x + other.dx <= self.x + self.dx
            && other.y + other.dy <= self.y + self.dy
            && other.z + other.dz <= self.z + self.dz
    }

    #[inline]
    pub fn fits(&self, l: u32, w: u32, h: u32) -> bool {
        l <= self.dx && w <= self.dy && h <= self.dz
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Orientation {
    pub l: u32,
    pub w: u32,
    pub h: u32,
    pub rotated: bool,
}

/// Generates up to 6 orthogonal 3D orientations (deduplicated).
pub fn orientation_variants(item: &ItemInput) -> Vec<Orientation> {
    let orig = Orientation {
        l: item.length_mm,
        w: item.width_mm,
        h: item.height_mm,
        rotated: false,
    };
    if !item.rotatable {
        return vec![orig];
    }
    let candidates = [
        (item.length_mm, item.width_mm, item.height_mm, false),
        (item.width_mm, item.length_mm, item.height_mm, true),
        (item.length_mm, item.height_mm, item.width_mm, true),
        (item.height_mm, item.length_mm, item.width_mm, true),
        (item.width_mm, item.height_mm, item.length_mm, true),
        (item.height_mm, item.width_mm, item.length_mm, true),
    ];
    let mut out = Vec::with_capacity(6);
    for (l, w, h, rotated) in candidates {
        if !out.iter().any(|o: &Orientation| o.l == l && o.w == w && o.h == h) {
            out.push(Orientation { l, w, h, rotated });
        }
    }
    out
}

#[derive(Debug, Clone)]
pub struct BoxUnit {
    pub item_idx: usize,
    pub weight_g: u64,
    pub volume_mm3: u128,
    pub priority: i32,
    pub stackable: bool,
    pub fragile: bool,
    pub max_stack_load_g: u64,
    pub orientations: Vec<Orientation>,
}

#[derive(Debug, Clone, Copy)]
pub struct PlacedBox {
    pub item_idx: usize,
    pub x: u32,
    pub y: u32,
    pub z: u32,
    pub l: u32,
    pub w: u32,
    pub h: u32,
    pub rotated: bool,
    pub stackable: bool,
    pub fragile: bool,
    pub max_stack_load_g: u64,
    pub carried_load_g: u64,
}
