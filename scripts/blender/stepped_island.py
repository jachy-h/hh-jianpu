#!/usr/bin/env python3
"""
Low-poly stepped floating island generator for the beat visualizer lab.

The island is ONE closed mesh:
  - one irregular convex footprint and one tapered rock body,
  - a narrow grass rim at z = 0,
  - 2-4 terraces carved inside the rim, each a full-width flat step,
  - vertical risers with a thin grass lip and a stone face.

No booleans and no separate islands.  Run with Blender:

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
    -P apps/web/src/features/beat-visualizer-lab/scene3d/blender/stepped_island.py -- \
    --profile low-high-low --seed 7 --render

Outputs (default: artifacts/island-blender/<name>/):
  <name>.blend   editable Blender scene (island + preview props)
  <name>.glb     island only, origin at rim level, +Y = travel direction
  <name>.png     preview render
"""

from __future__ import annotations

import argparse
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

# ---------------------------------------------------------------------------
# Palette (matches apps/web/src/features/beat-visualizer-lab/scene3d/palette.ts)
# ---------------------------------------------------------------------------

GRASS_HEX = "9fbd7b"
STONE_HEX = "b7b1a3"
DIRT_HEX = "b79b76"
BALL_HEX = "e2785c"
TRUNK_HEX = "8a6a4d"
PINE_HEX = "5f8a63"
FLOWER_HEX = "f0c96e"
ROCK_HEX = "aaa496"

SKY_TOP_HEX = "e3f2f5"
SKY_BOTTOM_HEX = "c4dbe3"

# ---------------------------------------------------------------------------
# Small math helpers
# ---------------------------------------------------------------------------


def srgb_to_linear(channel: float) -> float:
    if channel <= 0.04045:
        return channel / 12.92
    return ((channel + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_value: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    hex_value = hex_value.lstrip("#")
    values = [int(hex_value[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(srgb_to_linear(v) for v in values) + (alpha,)  # type: ignore[return-value]


def cross2(o, a, b) -> float:
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def convex_hull(points: list[tuple[float, float]]) -> list[tuple[float, float]]:
    pts = sorted(set(points))
    if len(pts) <= 2:
        return pts
    lower: list[tuple[float, float]] = []
    for point in pts:
        while len(lower) >= 2 and cross2(lower[-2], lower[-1], point) <= 0:
            lower.pop()
        lower.append(point)
    upper: list[tuple[float, float]] = []
    for point in reversed(pts):
        while len(upper) >= 2 and cross2(upper[-2], upper[-1], point) <= 0:
            upper.pop()
        upper.append(point)
    return lower[:-1] + upper[:-1]


def polygon_area(poly: list[tuple[float, float]]) -> float:
    area = 0.0
    for index, point in enumerate(poly):
        nxt = poly[(index + 1) % len(poly)]
        area += point[0] * nxt[1] - nxt[0] * point[1]
    return area * 0.5


def polygon_centroid(poly: list[tuple[float, float]]) -> tuple[float, float]:
    area = polygon_area(poly)
    if abs(area) < 1e-9:
        count = max(1, len(poly))
        return (
            sum(p[0] for p in poly) / count,
            sum(p[1] for p in poly) / count,
        )
    cx = 0.0
    cy = 0.0
    for index, point in enumerate(poly):
        nxt = poly[(index + 1) % len(poly)]
        factor = point[0] * nxt[1] - nxt[0] * point[1]
        cx += (point[0] + nxt[0]) * factor
        cy += (point[1] + nxt[1]) * factor
    return (cx / (6.0 * area), cy / (6.0 * area))


def scale_polygon(poly: list[tuple[float, float]], factor: float, center=None):
    if center is None:
        center = polygon_centroid(poly)
    return [
        (center[0] + (p[0] - center[0]) * factor, center[1] + (p[1] - center[1]) * factor)
        for p in poly
    ]


def clip_halfplane(
    poly: list[tuple[float, float]],
    origin: tuple[float, float],
    normal: tuple[float, float],
    keep_positive: bool = True,
) -> list[tuple[float, float]]:
    """Sutherland-Hodgman clip; keeps dot(p - origin, normal) >= 0."""
    if not poly:
        return []
    result: list[tuple[float, float]] = []
    count = len(poly)
    for index in range(count):
        a = poly[index]
        b = poly[(index + 1) % count]
        da = (a[0] - origin[0]) * normal[0] + (a[1] - origin[1]) * normal[1]
        db = (b[0] - origin[0]) * normal[0] + (b[1] - origin[1]) * normal[1]
        if not keep_positive:
            da, db = -da, -db
        ina = da >= -1e-12
        inb = db >= -1e-12
        if ina:
            result.append(a)
        if ina != inb:
            t = da / (da - db)
            result.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return result


def clean_polygon(poly: list[tuple[float, float]]) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    for point in poly:
        if not out or math.hypot(point[0] - out[-1][0], point[1] - out[-1][1]) > 1e-6:
            out.append(point)
    if len(out) > 1 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) <= 1e-6:
        out.pop()
    return out


def split_polygon_by_lines(
    poly: list[tuple[float, float]],
    lines: list[tuple[tuple[float, float], tuple[float, float]]],
) -> list[tuple[float, float]]:
    """Insert every line/polygon intersection into the polygon perimeter."""
    result: list[tuple[float, float]] = []
    for index, a in enumerate(poly):
        b = poly[(index + 1) % len(poly)]
        result.append(a)
        hits: list[float] = []
        dx = b[0] - a[0]
        dy = b[1] - a[1]
        for origin, normal in lines:
            denominator = dx * normal[0] + dy * normal[1]
            if abs(denominator) < 1e-12:
                continue
            t = ((origin[0] - a[0]) * normal[0] + (origin[1] - a[1]) * normal[1]) / denominator
            if 1e-6 < t < 1.0 - 1e-6:
                hits.append(t)
        for t in sorted(hits):
            result.append((a[0] + dx * t, a[1] + dy * t))
    return clean_polygon(result)


# ---------------------------------------------------------------------------
# Height profile parsing
# ---------------------------------------------------------------------------

HEIGHT_TOKENS = {
    "low": 0.0,
    "mid": 0.34,
    "high": 0.62,
    "higher": 1.24,
    "top": 1.55,
}


def parse_profile(raw: str, count: int | None) -> list[float]:
    raw = raw.strip().lower()
    if not raw:
        heights = [0.0, 0.62, 1.24]
    elif "," in raw or raw.replace(".", "").replace("-", "").isdigit():
        heights = [float(part) for part in raw.split(",") if part.strip()]
    else:
        tokens = raw.replace("_", "-").split("-")
        heights = []
        for token in tokens:
            token = token.strip()
            if token in HEIGHT_TOKENS:
                heights.append(HEIGHT_TOKENS[token])
            else:
                heights.append(float(token))
    if count is not None:
        if len(heights) < count:
            heights += [heights[-1] if heights else 0.0] * (count - len(heights))
        heights = heights[:count]
    if not 1 <= len(heights) <= 4:
        raise ValueError("profile must contain 1-4 levels")
    return heights


# ---------------------------------------------------------------------------
# Mesh builder
# ---------------------------------------------------------------------------


class MeshBuilder:
    def __init__(self) -> None:
        self.vertices: list[tuple[float, float, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.materials: list[int] = []
        self._lookup: dict[tuple[float, float, float], int] = {}

    def vertex(self, point, z: float) -> int:
        key = (round(float(point[0]), 4), round(float(point[1]), 4), round(float(z), 4))
        index = self._lookup.get(key)
        if index is None:
            index = len(self.vertices)
            self.vertices.append(key)
            self._lookup[key] = index
        return index

    def face(self, indices: list[int], material: int) -> None:
        if len(set(indices)) < 3:
            return
        self.faces.append(tuple(indices))
        self.materials.append(material)


def build_layout(
    heights: list[float],
    seed: int,
    radius_x: float = 1.42,
    radius_y: float = 1.5,
    sides: int = 9,
    rim_inset: float = 0.155,
    step_angle: float = 0.0,
) -> dict:
    """Plan-view layout shared by the mesh builder, preview props and manifest.

    step_angle rotates the terrace axis around Z. 0 keeps the original
    near → far staircase; 45° lays the steps diagonally so a side profile
    (low-high-low) is visible from the fixed 3/4 camera.
    """
    levels = len(heights)
    rng = random.Random(seed)

    # --- footprint ---------------------------------------------------------
    rotation = rng.uniform(-0.18, 0.18)
    ring: list[tuple[float, float]] = []
    for index in range(sides):
        angle = rotation + math.tau * index / sides + rng.uniform(-0.045, 0.045)
        jitter = 1.0 + rng.uniform(-0.055, 0.055)
        ring.append(
            (
                math.cos(angle) * radius_x * jitter,
                math.sin(angle) * radius_y * jitter,
            )
        )
    footprint = convex_hull(ring)
    if polygon_area(footprint) < 0:
        footprint.reverse()
    if len(footprint) < 5:
        raise ValueError("footprint collapsed")

    inner = scale_polygon(footprint, 1.0 - rim_inset)
    inner_center = polygon_centroid(inner)

    # --- band boundaries ---------------------------------------------------
    base_normal = (math.sin(step_angle), math.cos(step_angle))
    projections = [
        (p[0] - inner_center[0]) * base_normal[0] + (p[1] - inner_center[1]) * base_normal[1]
        for p in inner
    ]
    s_min, s_max = min(projections), max(projections)
    boundaries = []
    for level in range(1, levels):
        fraction = level / levels
        s_at = s_min + (s_max - s_min) * fraction + rng.uniform(-0.06, 0.06)
        tilt = rng.uniform(-0.13, 0.13) + math.sin(level * 2.1 + seed) * 0.05
        normal = (math.sin(step_angle + tilt), math.cos(step_angle + tilt))
        origin = (
            inner_center[0] + base_normal[0] * s_at,
            inner_center[1] + base_normal[1] * s_at,
        )
        boundaries.append((origin, normal))

    bands: list[list[tuple[float, float]]] = []
    for level in range(levels):
        poly = list(inner)
        if level > 0:
            poly = clip_halfplane(poly, boundaries[level - 1][0], boundaries[level - 1][1], True)
        if level < levels - 1:
            poly = clip_halfplane(poly, boundaries[level][0], boundaries[level][1], False)
        poly = clean_polygon(poly)
        bands.append(poly)

    inner_loop = split_polygon_by_lines(inner, boundaries)
    inverse_inset = 1.0 / (1.0 - rim_inset)
    outer_loop = [
        (
            inner_center[0] + (p[0] - inner_center[0]) * inverse_inset,
            inner_center[1] + (p[1] - inner_center[1]) * inverse_inset,
        )
        for p in inner_loop
    ]

    return {
        "rng": rng,
        "levels": levels,
        "footprint": footprint,
        "inner": inner,
        "boundaries": boundaries,
        "bands": bands,
        "inner_loop": inner_loop,
        "inner_center": inner_center,
        "outer_loop": outer_loop,
        "stepAngle": step_angle,
    }


def build_island(
    heights: list[float],
    seed: int,
    layout: dict | None = None,
    lip: float = 0.13,
    body_depth: float = 1.95,
) -> tuple[bpy.types.Object, dict]:
    if layout is None:
        layout = build_layout(heights, seed)
    levels = len(heights)
    builder = MeshBuilder()
    MAT_GRASS = 0
    MAT_STONE = 1
    MAT_DIRT = 2
    footprint = layout["footprint"]
    inner = layout["inner"]
    bands = layout["bands"]
    inner_loop = layout["inner_loop"]
    inner_center = layout["inner_center"]
    outer_loop = layout["outer_loop"]
    rng = layout["rng"]

    # --- top surfaces ------------------------------------------------------
    for level, poly in enumerate(bands):
        if len(poly) < 3:
            continue
        center = polygon_centroid(poly)
        center_index = builder.vertex(center, heights[level])
        indices = [builder.vertex(point, heights[level]) for point in poly]
        for index in range(len(indices)):
            builder.face(
                [center_index, indices[index], indices[(index + 1) % len(indices)]],
                MAT_GRASS,
            )

    # --- grass rim ---------------------------------------------------------
    for index in range(len(inner_loop)):
        nxt = (index + 1) % len(inner_loop)
        builder.face(
            [
                builder.vertex(outer_loop[index], 0.0),
                builder.vertex(outer_loop[nxt], 0.0),
                builder.vertex(inner_loop[nxt], 0.0),
                builder.vertex(inner_loop[index], 0.0),
            ],
            MAT_GRASS,
        )

    # --- risers between bands and between a band and the rim ---------------
    edges: dict[tuple[tuple[float, float], tuple[float, float]], dict] = {}
    for level, poly in enumerate(bands):
        for index in range(len(poly)):
            a = poly[index]
            b = poly[(index + 1) % len(poly)]
            key = (
                (round(a[0], 4), round(a[1], 4)),
                (round(b[0], 4), round(b[1], 4)),
            )
            reverse = (key[1], key[0])
            target = edges.get(key) or edges.get(reverse)
            if target is None:
                target = {"a": a, "b": b, "levels": []}
                edges[key] = target
            target["levels"].append(level)

    skipped = 0
    for edge in edges.values():
        a = edge["a"]
        b = edge["b"]
        levels_here = edge["levels"]
        if len(levels_here) == 2:
            h_a = heights[levels_here[0]]
            h_b = heights[levels_here[1]]
        else:
            # Edge on the inner rim: the rim outside is at zero.
            h_a = heights[levels_here[0]]
            h_b = 0.0
        high = max(h_a, h_b)
        low = min(h_a, h_b)
        if high - low < 0.02:
            skipped += 1
            continue

        lip_z = high - min(lip, (high - low) * 0.45)
        # Grass lip on the upper edge.
        a_high = builder.vertex(a, high)
        b_high = builder.vertex(b, high)
        a_lip = builder.vertex(a, lip_z)
        b_lip = builder.vertex(b, lip_z)
        builder.face([a_high, b_high, b_lip, a_lip], MAT_GRASS)
        # Stone face below the lip.
        if lip_z - low > 0.015:
            a_low = builder.vertex(a, low)
            b_low = builder.vertex(b, low)
            builder.face([a_lip, b_lip, b_low, a_low], MAT_DIRT)

    # --- rock body ---------------------------------------------------------
    body_rings: list[list[tuple[float, float, float]]] = []
    body_rings.append([(p[0], p[1], 0.0) for p in outer_loop])
    body_rings.append(
        [
            (
                inner_center[0] + (p[0] - inner_center[0]) * 0.985,
                inner_center[1] + (p[1] - inner_center[1]) * 0.985,
                -lip,
            )
            for p in outer_loop
        ]
    )

    ring_specs = [
        (0.925, -0.58, 0.055, 0.06),
        (0.70, -1.14, 0.075, 0.08),
        (0.43, -1.62, 0.09, 0.09),
    ]
    for ring_index, (factor, z, jitter_xy, jitter_z) in enumerate(ring_specs):
        points = []
        for index, point in enumerate(outer_loop):
            wobble = 1.0 + rng.uniform(-jitter_xy, jitter_xy)
            points.append(
                (
                    inner_center[0] + (point[0] - inner_center[0]) * factor * wobble,
                    inner_center[1] + (point[1] - inner_center[1]) * factor * wobble,
                    z + rng.uniform(-jitter_z, jitter_z),
                )
            )
        body_rings.append(points)

    tip = (
        inner_center[0] + rng.uniform(-0.08, 0.08),
        inner_center[1] + rng.uniform(-0.08, 0.08),
        -body_depth,
    )

    ring_indices: list[list[int]] = []
    for ring_points in body_rings:
        ring_indices.append([builder.vertex((p[0], p[1]), p[2]) for p in ring_points])
    tip_index = builder.vertex((tip[0], tip[1]), tip[2])

    count = len(outer_loop)
    for index in range(count):
        nxt = (index + 1) % count
        # Grass overhang strip from rim top to just under the rim.
        builder.face(
            [
                ring_indices[0][index],
                ring_indices[0][nxt],
                ring_indices[1][nxt],
                ring_indices[1][index],
            ],
            MAT_GRASS,
        )
        for ring_index in range(1, len(ring_indices) - 1):
            builder.face(
                [
                    ring_indices[ring_index][index],
                    ring_indices[ring_index][nxt],
                    ring_indices[ring_index + 1][nxt],
                    ring_indices[ring_index + 1][index],
                ],
                MAT_STONE,
            )
        builder.face(
            [
                ring_indices[-1][index],
                ring_indices[-1][nxt],
                tip_index,
            ],
            MAT_STONE,
        )

    # --- Blender mesh ------------------------------------------------------
    mesh = bpy.data.meshes.new("SteppedIslandMesh")
    mesh.from_pydata(builder.vertices, [], builder.faces)
    mesh.update()
    mesh.validate(verbose=False)

    for poly, material_index in zip(mesh.polygons, builder.materials):
        poly.material_index = min(material_index, 2)
        poly.use_smooth = False

    island = bpy.data.objects.new("SteppedIsland", mesh)
    bpy.context.collection.objects.link(island)

    grass_material = make_material("IslandGrass", GRASS_HEX, roughness=0.94)
    stone_material = make_material("IslandStone", STONE_HEX, roughness=1.0)
    dirt_material = make_material("IslandDirt", DIRT_HEX, roughness=1.0)
    mesh.materials.append(grass_material)
    mesh.materials.append(stone_material)
    mesh.materials.append(dirt_material)

    # Consistent outward normals on a closed volume.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    boundary_edges = sum(1 for edge in bm.edges if len(edge.link_faces) != 2)
    non_manifold = sum(1 for edge in bm.edges if not edge.is_manifold)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = False

    stats = {
        "vertices": len(builder.vertices),
        "faces": len(builder.faces),
        "boundary_edges": boundary_edges,
        "non_manifold_edges": non_manifold,
        "levels": levels,
        "heights": heights,
        "bands": [len(poly) for poly in bands],
        "flat_edges_skipped": skipped,
        "footprint": len(footprint),
    }
    return island, stats


# ---------------------------------------------------------------------------
# Materials / scene
# ---------------------------------------------------------------------------


def make_material(name: str, hex_value: str, roughness: float = 0.9, metallic: float = 0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = True
    nodes = material.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = hex_to_linear(hex_value)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    material.diffuse_color = hex_to_linear(hex_value)
    return material


def make_emission_material(name: str, hex_value: str, strength: float = 1.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    for node in list(nodes):
        nodes.remove(node)
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = hex_to_linear(hex_value)
    emission.inputs["Strength"].default_value = strength
    material.node_tree.links.new(emission.outputs["Emission"], output.inputs["Surface"])
    return material


def add_preview_props(island_heights: list[float], layout: dict, seed: int):
    rng = random.Random(seed + 4242)
    band_polys = layout["bands"]
    if not band_polys:
        return
    near = band_polys[0]
    near_center = polygon_centroid(near)
    middle = band_polys[min(1, len(band_polys) - 1)]
    middle_center = polygon_centroid(middle)
    middle_height = island_heights[min(1, len(island_heights) - 1)]
    ball_radius = 0.32
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=ball_radius, location=(0, 0, 0))
    ball = bpy.context.object
    ball.name = "PreviewBall"
    ball.location = (middle_center[0] + 0.42, middle_center[1] + 0.04, middle_height + ball_radius)
    ball.data.materials.append(make_material("PreviewBall", BALL_HEX, roughness=0.55))
    for poly in ball.data.polygons:
        poly.use_smooth = False

    glint = bpy.data.objects.new("PreviewGlint", None)
    bpy.context.collection.objects.link(glint)
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=1,
        radius=ball_radius * 0.22,
        location=(
            ball.location.x + ball_radius * 0.36,
            ball.location.y - ball_radius * 0.34,
            ball.location.z + ball_radius * 0.38,
        ),
    )
    glint = bpy.context.object
    glint.name = "PreviewGlint"
    glint.data.materials.append(make_emission_material("PreviewGlint", "fff1dc", 1.6))
    for poly in glint.data.polygons:
        poly.use_smooth = False

    # One pine on the middle terrace, framed to the left, + a few tufts.
    tree_x = middle_center[0] - 0.62
    tree_y = middle_center[1] + 0.1
    ground_z = middle_height
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=5,
        radius=0.06,
        depth=0.58,
        location=(tree_x, tree_y, ground_z + 0.29),
    )
    trunk = bpy.context.object
    trunk.name = "PreviewTrunk"
    trunk.data.materials.append(make_material("PreviewTrunk", TRUNK_HEX, roughness=1.0))

    pine_material = make_material("PreviewPine", PINE_HEX, roughness=0.95)
    tiers = [(0.62, 0.36, 0.38), (0.84, 0.28, 0.32), (1.04, 0.19, 0.26)]
    for tier_index, (z, radius, height) in enumerate(tiers):
        bpy.ops.mesh.primitive_cone_add(
            vertices=7,
            radius1=radius,
            radius2=0.0,
            depth=height,
            location=(tree_x, tree_y, ground_z + z),
        )
        cone = bpy.context.object
        cone.name = f"PreviewPineTier{tier_index}"
        cone.data.materials.append(pine_material)
        for poly in cone.data.polygons:
            poly.use_smooth = False

    flower_material = make_material("PreviewFlower", FLOWER_HEX, roughness=0.85)
    stem_material = make_material("PreviewStem", "6f8d58", roughness=1.0)
    for index in range(3):
        x = near_center[0] + rng.uniform(-0.72, 0.55)
        y = near_center[1] + rng.uniform(-0.45, 0.42)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=4,
            radius=0.016,
            depth=0.2,
            location=(x, y, island_heights[0] + 0.1),
        )
        stem = bpy.context.object
        stem.name = f"PreviewStem{index}"
        stem.data.materials.append(stem_material)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=0,
            radius=0.06,
            location=(x, y, island_heights[0] + 0.22),
        )
        flower = bpy.context.object
        flower.name = f"PreviewFlower{index}"
        flower.data.materials.append(flower_material)


def setup_render(bpy_scene, output_path: str, resolution=(1440, 1080)):
    bpy_scene.render.engine = "BLENDER_EEVEE"
    bpy_scene.render.resolution_x = resolution[0]
    bpy_scene.render.resolution_y = resolution[1]
    bpy_scene.render.resolution_percentage = 100
    bpy_scene.render.film_transparent = False
    bpy_scene.render.image_settings.file_format = "PNG"
    bpy_scene.render.filepath = output_path
    bpy_scene.render.fps = 30
    bpy_scene.view_settings.view_transform = "Standard"
    bpy_scene.view_settings.look = "None"
    bpy_scene.view_settings.exposure = 0.0
    bpy_scene.view_settings.gamma = 1.0

    eevee = bpy_scene.eevee
    for attribute, value in (
        ("taa_render_samples", 96),
        ("use_gtao", True),
        ("use_raytracing", True),
        ("use_shadows", True),
    ):
        if hasattr(eevee, attribute):
            try:
                setattr(eevee, attribute, value)
            except Exception:
                pass

    # World: soft sky blue, low strength so the sun still shapes the facets.
    world = bpy.data.worlds.new("IslandWorld")
    bpy_scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    if background is not None:
        background.inputs["Color"].default_value = hex_to_linear(SKY_BOTTOM_HEX)
        background.inputs["Strength"].default_value = 0.85

    # Camera: similar 3/4 angle to the metronome scene (right / above / near).
    camera_data = bpy.data.cameras.new("IslandCamera")
    camera = bpy.data.objects.new("IslandCamera", camera_data)
    bpy.context.collection.objects.link(camera)
    target = Vector((0.0, 0.05, 0.2))
    camera.location = Vector((9.2, -9.6, 8.4))
    direction = target - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 6.15
    bpy.context.scene.camera = camera

    # Warm sun from the near-right, cool fill from the back-left.
    sun_data = bpy.data.lights.new("IslandSun", "SUN")
    sun_data.energy = 3.9
    sun_data.color = hex_to_linear("fff0d0")[:3]
    sun_data.angle = math.radians(9.0)
    sun = bpy.data.objects.new("IslandSun", sun_data)
    bpy.context.collection.objects.link(sun)
    sun.location = Vector((6.5, -7.5, 12.0))
    sun.rotation_euler = (Vector((0, 0, 0)) - sun.location).to_track_quat("-Z", "Y").to_euler()

    fill_data = bpy.data.lights.new("IslandFill", "AREA")
    fill_data.energy = 120.0
    fill_data.color = hex_to_linear("cfe2ff")[:3]
    fill_data.shape = "DISK"
    fill_data.size = 7.0
    fill = bpy.data.objects.new("IslandFill", fill_data)
    bpy.context.collection.objects.link(fill)
    fill.location = Vector((-8.0, 4.0, 5.0))
    fill.rotation_euler = (Vector((0, 0, 0.4)) - fill.location).to_track_quat("-Z", "Y").to_euler()

    # Backdrop plane with a vertical sky gradient.  It is placed behind the
    # island relative to the camera and uses emission only.
    backdrop = create_backdrop(camera, target)
    return camera, backdrop


def create_backdrop(camera, target):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = "SkyBackdrop"
    plane.scale = (40.0, 40.0, 1.0)
    direction = (target - camera.location).normalized()
    plane.location = camera.location + direction * 26.0
    plane.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()

    material = bpy.data.materials.new("SkyBackdrop")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    for node in list(nodes):
        nodes.remove(node)
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    ramp = nodes.new("ShaderNodeValToRGB")
    texcoord = nodes.new("ShaderNodeTexCoord")
    separate = nodes.new("ShaderNodeSeparateXYZ")
    map_range = nodes.new("ShaderNodeMapRange")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hex_to_linear(SKY_BOTTOM_HEX)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = hex_to_linear(SKY_TOP_HEX)
    map_range.inputs["From Min"].default_value = -0.5
    map_range.inputs["From Max"].default_value = 0.5
    links.new(texcoord.outputs["Object"], separate.inputs["Vector"])
    links.new(separate.outputs["Y"], map_range.inputs["Value"])
    links.new(map_range.outputs["Result"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], emission.inputs["Color"])
    emission.inputs["Strength"].default_value = 1.0
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    plane.data.materials.append(material)
    return plane


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> None:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Build a low-poly stepped floating island")
    parser.add_argument("--profile", default="low-high-higher", help="low-high-low, 0,0.62,1.24, ...")
    parser.add_argument("--count", type=int, default=None, help="force number of levels")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--step-angle", type=float, default=0.0, help="terrace axis, degrees")
    parser.add_argument("--name", default=None)
    parser.add_argument("--out", default=None, help="output directory")
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--no-preview-props", action="store_true")
    parser.add_argument("--resolution", default="1440x1080")
    args = parser.parse_args(argv)

    heights = parse_profile(args.profile, args.count)
    name = args.name or f"island_{len(heights)}steps_{args.profile.replace(',', '_')}_seed{args.seed}"
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    out_dir = os.path.abspath(args.out or os.path.join(root, "artifacts", "island-blender", name))
    os.makedirs(out_dir, exist_ok=True)

    # Clean factory scene.
    bpy.ops.wm.read_factory_settings(use_empty=True)

    layout = build_layout(
        heights,
        args.seed,
        step_angle=math.radians(args.step_angle),
    )
    island, stats = build_island(heights, args.seed, layout)

    if not args.no_preview_props:
        add_preview_props(heights, layout, args.seed)

    resolution = tuple(int(part) for part in args.resolution.lower().split("x"))
    render_path = os.path.join(out_dir, f"{name}.png")
    blend_path = os.path.join(out_dir, f"{name}.blend")
    glb_path = os.path.join(out_dir, f"{name}.glb")

    camera, backdrop = setup_render(bpy.context.scene, render_path, resolution)

    # Export only the island (preview props + camera + lights excluded).
    bpy.ops.object.select_all(action="DESELECT")
    island.select_set(True)
    bpy.context.view_layer.objects.active = island
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
    )

    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    manifest_path = os.path.join(out_dir, f"{name}.json")
    write_manifest(
        manifest_path,
        name,
        heights,
        args.seed,
        layout,
        island,
        stats,
        os.path.basename(glb_path),
        os.path.basename(blend_path),
        os.path.basename(render_path),
    )

    print("ISLAND_STATS " + repr(stats))
    print("ISLAND_MANIFEST " + manifest_path)
    print("ISLAND_OUT " + out_dir)

    if args.render:
        bpy.ops.render.render(write_still=True)
        print("ISLAND_RENDER " + render_path)


def write_manifest(
    path: str,
    name: str,
    heights: list[float],
    seed: int,
    layout: dict,
    island: bpy.types.Object,
    stats: dict,
    glb_name: str,
    blend_name: str,
    render_name: str,
) -> None:
    import json

    xs = [vertex.co.x for vertex in island.data.vertices]
    ys = [vertex.co.y for vertex in island.data.vertices]
    zs = [vertex.co.z for vertex in island.data.vertices]
    pads = []
    for level, poly in enumerate(layout["bands"]):
        if len(poly) < 3:
            continue
        cx, cy = polygon_centroid(poly)
        pads.append(
            {
                "note": level,
                "height": round(heights[level], 4),
                "x": round(cx, 4),
                # Blender +Y is glTF -Z (travel direction in the web scene).
                "z": round(-cy, 4),
            }
        )

    manifest = {
        "name": name,
        "source": "scripts/blender/stepped_island.py",
        "seed": seed,
        "levels": len(heights),
        "profile": [round(h, 4) for h in heights],
        "rimHeight": 0.0,
        "stepAngle": round(math.degrees(layout.get("stepAngle", 0.0)), 3),
        # glTF / three.js coordinates: X right, Y up, Z toward the camera.
        "bounds": {
            "min": [round(min(xs), 4), round(min(zs), 4), round(-max(ys), 4)],
            "max": [round(max(xs), 4), round(max(zs), 4), round(-min(ys), 4)],
        },
        "footprint": {
            "radiusX": 1.42,
            "radiusY": 1.5,
            "sides": 9,
        },
        "pads": pads,
        "materials": ["IslandGrass", "IslandStone", "IslandDirt"],
        "stats": stats,
        "files": {
            "glb": glb_name,
            "blend": blend_name,
            "preview": render_name,
        },
    }
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


if __name__ == "__main__":
    main()
