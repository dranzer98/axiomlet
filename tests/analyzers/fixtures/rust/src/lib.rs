//! Fixture crate root for syntax-aware Rust extraction.

mod util;
#[path = "pathmod/custom.rs"]
mod renamed;

pub use util::helper;
use std::collections::HashMap;
use crate::util::{helper as h, nested::{Leaf, other}};
use super::missing;

#[cfg(feature = "never")]
use only_with_feature::Thing;

extern crate libc;

pub fn demo(map: HashMap<String, String>) {
    let _ = (h, map);
}
