//! Geradores determinísticos de malhas primitivas (`box`, `plane`, `sphere`, `cylinder`) no
//! sistema Z-up destro com transformação Euler XYZ + escala por eixo em metros.

use std::f32::consts::{PI, TAU};

use render_core::scene::SceneMesh;
use render_core::{Mat4, Vec3};

use crate::scene_spec::BenchPrimitive;

#[derive(Default)]
struct MeshData {
    positions: Vec<f32>,
    normals: Vec<f32>,
    uvs: Vec<f32>,
    indices: Vec<u32>,
}

impl MeshData {
    fn push_vertex(&mut self, p: [f32; 3], n: [f32; 3], uv: [f32; 2]) -> u32 {
        let idx = (self.positions.len() / 3) as u32;
        self.positions.extend_from_slice(&p);
        self.normals.extend_from_slice(&n);
        self.uvs.extend_from_slice(&uv);
        idx
    }

    fn push_tri(&mut self, a: u32, b: u32, c: u32) {
        self.indices.extend_from_slice(&[a, b, c]);
    }
}

fn gen_box(m: &mut MeshData) {
    let faces: [([f32; 3], [[f32; 3]; 4]); 6] = [
        ([0.0, 0.0, -1.0], [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]]),
        ([0.0, 0.0, 1.0], [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]]),
        ([0.0, -1.0, 0.0], [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]]),
        ([0.0, 1.0, 0.0], [[0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]]),
        ([-1.0, 0.0, 0.0], [[-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5]]),
        ([1.0, 0.0, 0.0], [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]]),
    ];
    let uv = [[0.0, 1.0], [1.0, 1.0], [1.0, 0.0], [0.0, 0.0]];
    for (n, corners) in faces {
        let base = (m.positions.len() / 3) as u32;
        for (i, c) in corners.into_iter().enumerate() {
            m.push_vertex(c, n, uv[i]);
        }
        m.push_tri(base, base + 1, base + 2);
        m.push_tri(base, base + 2, base + 3);
    }
}

fn gen_plane(m: &mut MeshData) {
    let corners = [[-0.5, -0.5, 0.0], [0.5, -0.5, 0.0], [0.5, 0.5, 0.0], [-0.5, 0.5, 0.0]];
    let uv = [[0.0, 1.0], [1.0, 1.0], [1.0, 0.0], [0.0, 0.0]];
    let base = (m.positions.len() / 3) as u32;
    for (i, c) in corners.into_iter().enumerate() {
        m.push_vertex(c, [0.0, 0.0, 1.0], uv[i]);
    }
    m.push_tri(base, base + 1, base + 2);
    m.push_tri(base, base + 2, base + 3);
}

fn gen_sphere(m: &mut MeshData, u_seg: u32) {
    let v_seg = (u_seg / 2).max(8);
    let cols = u_seg + 1;
    let r = 0.5_f32;
    for iv in 0..=v_seg {
        let v = iv as f32 / v_seg as f32;
        let phi = v * PI;
        let sin_phi = phi.sin();
        let cos_phi = phi.cos();
        for iu in 0..=u_seg {
            let u = iu as f32 / u_seg as f32;
            let theta = u * TAU;
            let nx = sin_phi * theta.cos();
            let ny = sin_phi * theta.sin();
            let nz = cos_phi;
            m.push_vertex([r * nx, r * ny, r * nz], [nx, ny, nz], [u, 1.0 - v]);
        }
    }
    for iv in 0..v_seg {
        for iu in 0..u_seg {
            let i00 = iv * cols + iu;
            let i10 = i00 + 1;
            let i01 = (iv + 1) * cols + iu;
            let i11 = i01 + 1;
            if iv != 0 {
                m.push_tri(i00, i01, i10);
            }
            if iv + 1 != v_seg {
                m.push_tri(i10, i01, i11);
            }
        }
    }
}

fn gen_cylinder(m: &mut MeshData, segs: u32) {
    let r = 0.5_f32;
    let half_h = 0.5_f32;
    // Corpo lateral
    let side_base = (m.positions.len() / 3) as u32;
    for i in 0..=segs {
        let u = i as f32 / segs as f32;
        let ang = u * TAU;
        let nx = ang.cos();
        let ny = ang.sin();
        m.push_vertex([r * nx, r * ny, -half_h], [nx, ny, 0.0], [u, 0.0]);
        m.push_vertex([r * nx, r * ny, half_h], [nx, ny, 0.0], [u, 1.0]);
    }
    for i in 0..segs {
        let b0 = side_base + i * 2;
        let t0 = b0 + 1;
        let b1 = b0 + 2;
        let t1 = b0 + 3;
        m.push_tri(b0, b1, t1);
        m.push_tri(b0, t1, t0);
    }
    // Tampas superior (+Z) e inferior (-Z)
    for (z, nz, flip) in [(half_h, 1.0_f32, false), (-half_h, -1.0_f32, true)] {
        let center = m.push_vertex([0.0, 0.0, z], [0.0, 0.0, nz], [0.5, 0.5]);
        let rim_start = (m.positions.len() / 3) as u32;
        for i in 0..=segs {
            let ang = (i as f32 / segs as f32) * TAU;
            let (c, s) = (ang.cos(), ang.sin());
            m.push_vertex([r * c, r * s, z], [0.0, 0.0, nz], [0.5 + 0.5 * c, 0.5 + 0.5 * s]);
        }
        for i in 0..segs {
            let a = rim_start + i;
            let b = rim_start + i + 1;
            if flip {
                m.push_tri(center, b, a);
            } else {
                m.push_tri(center, a, b);
            }
        }
    }
}

/// Matriz linear Euler XYZ (`Rz * Ry * Rx`) * escala, seguindo `rotation_mode = 'XYZ'` do Blender.
fn transform_point(p: [f32; 3], pos: [f32; 3], rot_deg: [f32; 3], scale: [f32; 3]) -> [f32; 3] {
    let sx = p[0] * scale[0];
    let sy = p[1] * scale[1];
    let sz = p[2] * scale[2];
    let (rx, ry, rz) = (rot_deg[0].to_radians(), rot_deg[1].to_radians(), rot_deg[2].to_radians());
    let (cx, sx_r) = (rx.cos(), rx.sin());
    let (cy, sy_r) = (ry.cos(), ry.sin());
    let (cz, sz_r) = (rz.cos(), rz.sin());
    // Rx
    let y1 = sy * cx - sz * sx_r;
    let z1 = sy * sx_r + sz * cx;
    let x1 = sx;
    // Ry
    let x2 = x1 * cy + z1 * sy_r;
    let z2 = -x1 * sy_r + z1 * cy;
    let y2 = y1;
    // Rz
    let x3 = x2 * cz - y2 * sz_r;
    let y3 = x2 * sz_r + y2 * cz;
    let z3 = z2;
    [x3 + pos[0], y3 + pos[1], z3 + pos[2]]
}

fn transform_normal(n: [f32; 3], rot_deg: [f32; 3], scale: [f32; 3]) -> [f32; 3] {
    let inv = [
        if scale[0].abs() > 1e-6 { 1.0 / scale[0] } else { 1.0 },
        if scale[1].abs() > 1e-6 { 1.0 / scale[1] } else { 1.0 },
        if scale[2].abs() > 1e-6 { 1.0 / scale[2] } else { 1.0 },
    ];
    let v = transform_point(n, [0.0, 0.0, 0.0], rot_deg, inv);
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt().max(1e-8);
    [v[0] / len, v[1] / len, v[2] / len]
}

/// Constrói a malha em espaço mundo com AABB exata e normais ortonormalizadas para uma primitiva.
pub fn build_primitive_mesh(prim: &BenchPrimitive) -> Result<(SceneMesh, [f32; 6]), String> {
    let mut raw = MeshData::default();
    let segs = prim.segments.unwrap_or(32).clamp(8, 128);
    match prim.kind.as_str() {
        "box" => gen_box(&mut raw),
        "plane" => gen_plane(&mut raw),
        "sphere" => gen_sphere(&mut raw, segs),
        "cylinder" => gen_cylinder(&mut raw, segs),
        other => return Err(format!("primitiva desconhecida: {other}")),
    }

    let mut positions = Vec::with_capacity(raw.positions.len());
    let mut normals = Vec::with_capacity(raw.normals.len());
    let mut min = [f32::INFINITY; 3];
    let mut max = [f32::NEG_INFINITY; 3];
    for i in (0..raw.positions.len()).step_by(3) {
        let pt = transform_point(
            [raw.positions[i], raw.positions[i + 1], raw.positions[i + 2]],
            prim.position,
            prim.rotation_deg,
            prim.scale,
        );
        let nm = transform_normal([raw.normals[i], raw.normals[i + 1], raw.normals[i + 2]], prim.rotation_deg, prim.scale);
        for c in 0..3 {
            min[c] = min[c].min(pt[c]);
            max[c] = max[c].max(pt[c]);
        }
        positions.extend_from_slice(&pt);
        normals.extend_from_slice(&nm);
    }
    let aabb = [min[0], min[1], min[2], max[0], max[1], max[2]];
    let vertex_count = (positions.len() / 3) as u32;
    let index_count = raw.indices.len() as u32;
    let hash = render_core::mesh_hash(&render_core::MeshParts {
        vertex_count,
        index_count,
        positions: &positions,
        normals: &normals,
        uvs: &raw.uvs,
        indices: &raw.indices,
        groups: &[],
    });
    let mesh = SceneMesh {
        hash,
        vertex_count,
        index_count,
        positions,
        normals,
        uvs: raw.uvs,
        indices: raw.indices,
        aabb: Some(aabb),
        ..SceneMesh::default()
    };
    let _ = (Mat4::IDENTITY, Vec3::ZERO);
    Ok((mesh, aabb))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caixa_rotacionada_preserva_normais_unitarias_e_aabb() {
        let p = BenchPrimitive {
            id: "b1".into(),
            kind: "box".into(),
            material_id: "m".into(),
            position: [1.0, 2.0, 0.5],
            rotation_deg: [0.0, 0.0, 90.0],
            scale: [2.0, 1.0, 1.0],
            segments: None,
        };
        let (mesh, aabb) = build_primitive_mesh(&p).unwrap();
        assert_eq!(mesh.vertex_count, 24);
        assert_eq!(mesh.index_count, 36);
        assert!((aabb[0] - 0.5).abs() < 1e-5 && (aabb[3] - 1.5).abs() < 1e-5);
        assert!((aabb[1] - 1.0).abs() < 1e-5 && (aabb[4] - 3.0).abs() < 1e-5);
        assert!((aabb[2] - 0.0).abs() < 1e-5 && (aabb[5] - 1.0).abs() < 1e-5);
        for n in mesh.normals.chunks_exact(3) {
            let len = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt();
            assert!((len - 1.0).abs() < 1e-5);
        }
    }

    #[test]
    fn esfera_e_cilindro_unitarios_cobrem_faixa_esperada() {
        for kind in ["sphere", "cylinder", "plane"] {
            let p = BenchPrimitive {
                id: kind.into(),
                kind: kind.into(),
                material_id: "m".into(),
                position: [0.0, 0.0, 0.0],
                rotation_deg: [0.0, 0.0, 0.0],
                scale: [1.0, 1.0, 1.0],
                segments: Some(32),
            };
            let (mesh, aabb) = build_primitive_mesh(&p).unwrap();
            assert!(mesh.index_count > 0);
            assert!((aabb[0] + 0.5).abs() < 1e-4 && (aabb[3] - 0.5).abs() < 1e-4);
            if kind != "plane" {
                assert!((aabb[2] + 0.5).abs() < 1e-4 && (aabb[5] - 0.5).abs() < 1e-4);
            }
        }
    }
}
