"""
Upgraded battle warrior, helmet, weapon, shield & boss-prop generator ("1-Day Build" aesthetic).
Run headless:
  blender -b --factory-startup -P make_warriors.py -- <output_dir>
Produces: warriors.glb (+ temporary _preview_warriors.png)
All meshes use local pivot at (0,0,0) with Blender -Y forward (= glTF +Z) and +Z up (= glTF +Y).
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.dirname(__file__)
os.makedirs(OUT, exist_ok=True)
TAU = math.tau

MAT_MAIN = None
MAT_TRIM = None
MAT_GLOW = None
MAT_SCARF = None
MAT_SHIELD_FACE = None
MAT_BEARD = None


def material(name, color, rough=0.4, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nodes = m.node_tree.nodes
    b = nodes.get("Principled BSDF")
    if b is None:
        b = nodes.new("ShaderNodeBsdfPrincipled")
        out = nodes.get("Material Output") or nodes.new("ShaderNodeOutputMaterial")
        m.node_tree.links.new(b.outputs[0], out.inputs[0])
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    m.diffuse_color = (*color, 1)
    return m


def reset():
    global MAT_MAIN, MAT_TRIM, MAT_GLOW, MAT_SCARF, MAT_SHIELD_FACE, MAT_BEARD
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MAT_MAIN = material("ArmorMain", (0.86, 0.80, 0.68), rough=0.32, metal=0.45)
    MAT_TRIM = material("ArmorTrim", (0.86, 0.64, 0.22), rough=0.22, metal=0.92)
    MAT_GLOW = material("ArmorGlow", (1.0, 0.45, 0.14), rough=0.2, metal=0.0, emit=(1.0, 0.4, 0.1), strength=6.0)
    MAT_SCARF = material("ArmorScarf", (0.09, 0.68, 0.50), rough=0.72, metal=0.05)
    MAT_SHIELD_FACE = material("ShieldFace", (0.20, 0.52, 0.34), rough=0.34, metal=0.1)
    MAT_BEARD = material("ArmorBeard", (0.90, 0.88, 0.84), rough=0.68, metal=0.0)


def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def apply_tf(o, loc=False):
    activate(o)
    bpy.ops.object.transform_apply(location=loc, rotation=True, scale=True)


def set_mat(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)


def add_box_uv(o, scale=1.4):
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(me)
    bm.free()


def autosmooth(o, angle=0.65):
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) != 2 or e.calc_face_angle(0) > angle:
            e.smooth = False
    bm.to_mesh(me)
    bm.free()


def bevel(o, width=0.015, seg=2):
    m = o.modifiers.new("bev", "BEVEL")
    m.width = width
    m.segments = seg
    m.limit_method = "ANGLE"
    activate(o)
    bpy.ops.object.modifier_apply(modifier=m.name)


def boolean(target, cutter, op="DIFFERENCE"):
    m = target.modifiers.new("bool", "BOOLEAN")
    m.object = cutter
    m.operation = op
    try:
        m.solver = "EXACT"
    except Exception:
        pass
    activate(target)
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def join_at_origin(objs, name, apply_box_uv=True):
    for o in objs:
        apply_tf(o, loc=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    o.location = (0, 0, 0)
    autosmooth(o)
    if apply_box_uv:
        add_box_uv(o, scale=1.5)
    return o


def link(name, bm, mat=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if mat:
        set_mat(o, mat)
    return o


def lathe(name, prof, mat, seg=32, scale=(1, 1, 1), loc=(0, 0, 0)):
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(TAU * j / seg), r * math.sin(TAU * j / seg), z)) for j in range(seg)])
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        for j in range(seg):
            k = (j + 1) % seg
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[j], a[k], b[0]))
            else:
                bm.faces.new((a[j], a[k], b[k], b[j]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    o = link(name, bm, mat)
    o.scale = scale
    o.location = loc
    apply_tf(o)
    return o


def cube(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bev=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    apply_tf(o)
    if bev > 0:
        bevel(o, bev, 2)
    if mat:
        set_mat(o, mat)
    return o


def cyl(name, r, h, loc=(0, 0, 0), rot=(0, 0, 0), verts=24, mat=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if mat:
        set_mat(o, mat)
    return o


def cone(name, r1, r2, h, loc=(0, 0, 0), rot=(0, 0, 0), verts=20, mat=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if mat:
        set_mat(o, mat)
    return o


def sphere(name, r, loc=(0, 0, 0), scale=(1, 1, 1), sub=2, mat=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    apply_tf(o)
    if mat:
        set_mat(o, mat)
    return o


def extrude_poly_x(name, pts_yz, thickness, mat, bev=0.01):
    bm = bmesh.new()
    vs = [bm.verts.new((-thickness / 2, y, z)) for (y, z) in pts_yz]
    f = bm.faces.new(vs)
    res = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)], vec=(thickness, 0, 0))
    o = link(name, bm, mat)
    if bev > 0:
        bevel(o, bev, 2)
    return o


def extrude_poly_y(name, pts_xz, thickness, mat, bev=0.01):
    bm = bmesh.new()
    vs = [bm.verts.new((x, -thickness / 2, z)) for (x, z) in pts_xz]
    f = bm.faces.new(vs)
    res = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)], vec=(0, thickness, 0))
    o = link(name, bm, mat)
    if bev > 0:
        bevel(o, bev, 2)
    return o


def export(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
    )
    print("EXPORTED", path)


def preview(path, cam_loc, look_at, lens=40, res=(1600, 820)):
    scn = bpy.context.scene
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scn.collection.objects.link(cam)
    cam.location = cam_loc
    d = Vector(look_at) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    scn.camera = cam
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "MATERIAL"
    scn.display.shading.show_shadows = True
    scn.display.shading.show_cavity = True
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


# ---------------------------------------------------------------- body parts
def make_torso():
    parts = [
        lathe("cuirass", [
            (0.0, 0.06), (0.19, 0.08), (0.18, 0.22), (0.25, 0.36),
            (0.28, 0.49), (0.25, 0.58), (0.14, 0.63), (0.0, 0.63),
        ], MAT_MAIN, seg=18, scale=(1.05, 0.74, 1.0)),
        cube("sternum", (0.05, 0.055, 0.30), (0, -0.215, 0.41), mat=MAT_TRIM, bev=0.008),
        lathe("gorget", [(0.11, 0.58), (0.175, 0.58), (0.165, 0.645), (0.11, 0.645)], MAT_TRIM, seg=20, scale=(1.0, 0.9, 1.0)),
        sphere("core", 0.058, (0, -0.23, 0.44), scale=(0.88, 0.45, 1.2), sub=1, mat=MAT_GLOW),
        lathe("belt", [(0.195, 0.06), (0.23, 0.06), (0.23, 0.145), (0.195, 0.145)], MAT_TRIM, seg=20, scale=(1.05, 0.78, 1.0)),
        cube("buckle", (0.10, 0.055, 0.10), (0, -0.19, 0.10), mat=MAT_GLOW, bev=0.01),
        cube("spine", (0.10, 0.065, 0.36), (0, 0.195, 0.39), mat=MAT_TRIM, bev=0.012),
    ]
    vplate = extrude_poly_y("vplate", [(-0.21, 0.52), (0.0, 0.56), (0.21, 0.52), (0.17, 0.34), (0.0, 0.25), (-0.17, 0.34)], 0.085, MAT_MAIN, 0.015)
    vplate.location = (0, -0.175, 0)
    parts.append(vplate)
    for w, tx, ty in [(0.15, -0.14, -0.135), (0.15, 0.14, -0.135), (0.21, 0.0, -0.155), (0.23, 0.0, 0.155)]:
        parts.append(cube("tasset", (w, 0.042, 0.23), (tx, ty, 0.02), (math.radians(-10 if ty < 0 else 10), 0, 0), MAT_MAIN, 0.012))
        parts.append(cube("tasset_trim", (w + 0.012, 0.05, 0.032), (tx, ty * 1.06, -0.075), (math.radians(-10 if ty < 0 else 10), 0, 0), MAT_TRIM, 0.005))
    for sx in (-1, 1):
        parts.append(cube("hip_side", (0.048, 0.20, 0.25), (sx * 0.225, 0.0, 0.01), (0, sx * math.radians(-14), 0), MAT_MAIN, 0.012))
    return join_at_origin(parts, "warrior_torso")


def make_pauldron():
    parts = [
        lathe("pshell", [(0.0, 0.12), (0.125, 0.10), (0.18, 0.03), (0.19, -0.06), (0.145, -0.06), (0.135, 0.02), (0.09, 0.075), (0.0, 0.09)], MAT_MAIN, seg=20, scale=(1.05, 1.15, 1.0)),
        lathe("prim", [(0.16, -0.075), (0.198, -0.075), (0.198, -0.035), (0.16, -0.035)], MAT_TRIM, seg=20, scale=(1.05, 1.15, 1.0)),
        cube("pcrest", (0.042, 0.27, 0.065), (0, 0, 0.115), mat=MAT_TRIM, bev=0.01),
    ]
    return join_at_origin(parts, "warrior_pauldron")


def make_pauldron_brazier():
    """Crenellated castle-turret shoulder pauldron topped with a roaring brazier flame (Rook & King bosses)."""
    parts = [
        lathe("bturret", [(0.0, -0.08), (0.20, -0.08), (0.21, 0.10), (0.24, 0.14), (0.24, 0.25), (0.16, 0.25), (0.16, 0.18), (0.0, 0.18)], MAT_MAIN, seg=20),
        lathe("btrim", [(0.20, 0.09), (0.255, 0.11), (0.255, 0.155), (0.20, 0.155)], MAT_TRIM, seg=20),
        # Flaming bowl & roaring tongues of fire
        cone("bfire_core", 0.14, 0.0, 0.36, (0, 0, 0.35), verts=10, mat=MAT_GLOW),
        cone("bfire_l", 0.08, 0.0, 0.26, (-0.07, -0.04, 0.32), (0, math.radians(-18), 0), verts=8, mat=MAT_GLOW),
        cone("bfire_r", 0.08, 0.0, 0.28, (0.07, 0.03, 0.33), (math.radians(12), math.radians(16), 0), verts=8, mat=MAT_GLOW),
    ]
    turret = parts[0]
    for i in range(3):
        c = cube("bcut", (0.62, 0.08, 0.12), (0, 0, 0.24), (0, 0, math.radians(30 + i * 60)))
        boolean(turret, c)
    return join_at_origin(parts, "pauldron_brazier")


def make_arm():
    parts = [
        sphere("shoulder_joint", 0.076, (0, 0, 0), sub=1, mat=MAT_TRIM),
        cyl("upper_arm", 0.074, 0.22, (0, 0, -0.11), verts=14, mat=MAT_MAIN),
        sphere("elbow", 0.07, (0, -0.01, -0.225), scale=(1.0, 1.05, 0.9), sub=1, mat=MAT_TRIM),
        cyl("forearm", 0.066, 0.20, (0, -0.035, -0.32), (math.radians(-16), 0, 0), verts=14, mat=MAT_MAIN),
        cube("vambrace", (0.092, 0.062, 0.18), (0, -0.015, -0.32), (math.radians(-16), 0, 0), mat=MAT_TRIM, bev=0.01),
        cube("gauntlet", (0.098, 0.112, 0.106), (0, -0.06, -0.46), mat=MAT_MAIN, bev=0.02),
        cube("knuckles", (0.104, 0.036, 0.052), (0, -0.11, -0.46), mat=MAT_TRIM, bev=0.008),
    ]
    return join_at_origin(parts, "warrior_arm")


def make_leg():
    parts = [
        sphere("hip_joint", 0.082, (0, 0, 0), sub=1, mat=MAT_TRIM),
        cyl("thigh", 0.094, 0.28, (0, 0, -0.15), verts=14, mat=MAT_MAIN),
        sphere("knee_cap", 0.078, (0, -0.055, -0.31), scale=(0.95, 0.85, 1.25), sub=1, mat=MAT_TRIM),
        cyl("shin", 0.08, 0.28, (0, 0.01, -0.46), verts=14, mat=MAT_MAIN),
        cube("greave_ridge", (0.052, 0.052, 0.24), (0, -0.07, -0.46), mat=MAT_TRIM, bev=0.01),
        cube("boot_heel", (0.132, 0.16, 0.10), (0, 0.0, -0.61), mat=MAT_MAIN, bev=0.018),
        cube("boot_toe", (0.138, 0.15, 0.08), (0, -0.115, -0.62), (math.radians(-6), 0, 0), mat=MAT_TRIM, bev=0.018),
    ]
    return join_at_origin(parts, "warrior_leg")


def make_cape():
    bm = bmesh.new()
    rows, cols = 7, 6
    grid = []
    for r in range(rows):
        t = r / (rows - 1)
        w = 0.27 + t * 0.27
        y = 0.03 + t * 0.30 + math.sin(t * math.pi) * 0.05
        z = -t * 0.94
        row = []
        for c in range(cols):
            u = c / (cols - 1) - 0.5
            wave = math.cos(u * math.pi * 2.0) * 0.025 * t
            row.append(bm.verts.new((u * 2.0 * w, y + wave, z)))
        grid.append(row)
    for r in range(rows - 1):
        for c in range(cols - 1):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    cape = link("cape_mesh", bm, MAT_MAIN)
    sol = cape.modifiers.new("sol", "SOLIDIFY")
    sol.thickness = 0.026
    sol.offset = 0
    activate(cape)
    bpy.ops.object.modifier_apply(modifier=sol.name)
    clasps = [
        sphere("clasp_l", 0.048, (-0.24, 0.02, -0.01), sub=1, mat=MAT_TRIM),
        sphere("clasp_r", 0.048, (0.24, 0.02, -0.01), sub=1, mat=MAT_TRIM),
        cube("cape_bar", (0.52, 0.042, 0.042), (0, 0.03, -0.01), mat=MAT_TRIM, bev=0.008),
    ]
    return join_at_origin([cape] + clasps, "warrior_cape")


def make_scarf():
    """Iconic flowing neck scarf + two windswept ribbon tails (emerald on White, ember on Black)."""
    parts = [
        lathe("sc_collar", [(0.135, -0.04), (0.205, -0.035), (0.215, 0.03), (0.145, 0.045)], MAT_SCARF, seg=22, scale=(1.05, 1.0, 1.0)),
    ]
    for sx, length, spread in ((-1, 0.86, 0.22), (1, 0.72, 0.14)):
        bm = bmesh.new()
        steps = 7
        prev = None
        for i in range(steps):
            t = i / (steps - 1)
            cx = sx * (0.08 + t * spread)
            cy = 0.17 + t * 0.56 + math.sin(t * math.pi * 1.4) * 0.08
            cz = -0.02 - t * length * 0.52
            hw = 0.075 * (1.0 - t * 0.35)
            v0 = bm.verts.new((cx - hw, cy, cz + 0.02))
            v1 = bm.verts.new((cx + hw, cy, cz - 0.02))
            if prev:
                bm.faces.new((prev[0], prev[1], v1, v0))
            prev = (v0, v1)
        tail = link("sc_tail", bm, MAT_SCARF)
        sol = tail.modifiers.new("sol", "SOLIDIFY")
        sol.thickness = 0.022
        sol.offset = 0
        activate(tail)
        bpy.ops.object.modifier_apply(modifier=sol.name)
        parts.append(tail)
    return join_at_origin(parts, "warrior_scarf")


def make_king_starburst():
    """Dramatic radial fan of 6 glowing-edged greatsword blades behind King & Queen bosses."""
    parts = []
    angles = [-68, -42, -16, 16, 42, 68]
    for idx, deg in enumerate(angles):
        a = math.radians(deg)
        length = 1.45 if idx in (1, 4) else (1.28 if idx in (2, 3) else 1.05)
        blade = extrude_poly_y("sb_blade", [(-0.07, 0.12), (0.07, 0.12), (0.048, length - 0.22), (0.0, length), (-0.048, length - 0.22)], 0.028, MAT_MAIN, 0.006)
        core = cube("sb_glow", (0.032, 0.036, length * 0.68), (0, 0, length * 0.44), mat=MAT_GLOW, bev=0.004)
        grp = join_at_origin([blade, core], f"sb_{idx}", apply_box_uv=False)
        grp.rotation_euler = (math.radians(-10), a, 0)
        grp.location = (0, 0.18, 0.05)
        parts.append(grp)
    # Central brass fan collar
    parts.append(lathe("sb_hub", [(0, 0), (0.24, 0), (0.22, 0.12), (0, 0.12)], MAT_TRIM, seg=18))
    parts[-1].rotation_euler = (math.radians(90), 0, 0)
    parts[-1].location = (0, 0.16, 0.05)
    return join_at_origin(parts, "king_starburst")


# ---------------------------------------------------------------- helmets
def visor_base(name, scale=(1, 1, 1)):
    return [
        lathe(f"{name}_neck", [(0.0, 0.0), (0.11, 0.0), (0.12, 0.08), (0.13, 0.14), (0.0, 0.14)], MAT_MAIN, seg=18, scale=scale),
        cube(f"{name}_visor", (0.19 * scale[0], 0.06, 0.042), (0, -0.115 * scale[1], 0.175), mat=MAT_TRIM, bev=0.008),
        cube(f"{name}_slit", (0.145 * scale[0], 0.04, 0.022), (0, -0.132 * scale[1], 0.165), mat=MAT_GLOW, bev=0.004),
    ]


def make_helm_pawn():
    """Smooth carved wooden-hero pawn dome with clean recessed T-visor."""
    parts = [
        lathe("pneck", [(0.0, 0.0), (0.11, 0.0), (0.12, 0.09), (0.14, 0.13), (0.0, 0.13)], MAT_MAIN, seg=24),
        lathe("pdome", [(0.0, 0.09), (0.16, 0.12), (0.185, 0.21), (0.17, 0.31), (0.10, 0.39), (0.0, 0.415)], MAT_MAIN, seg=28),
        lathe("pbrim", [(0.14, 0.11), (0.19, 0.11), (0.18, 0.145), (0.14, 0.145)], MAT_TRIM, seg=24),
        # Clean T-visor glow
        cube("pslit_h", (0.15, 0.04, 0.024), (0, -0.168, 0.215), mat=MAT_GLOW, bev=0.004),
        cube("pslit_v", (0.028, 0.04, 0.10), (0, -0.168, 0.175), mat=MAT_GLOW, bev=0.004),
    ]
    return join_at_origin(parts, "helm_pawn")


def make_helm_rook():
    parts = visor_base("rook", (1.14, 1.06, 1.0))
    tower = lathe("rtower", [(0.0, 0.06), (0.165, 0.06), (0.175, 0.24), (0.21, 0.28), (0.21, 0.44), (0.145, 0.44), (0.145, 0.34), (0.0, 0.34)], MAT_MAIN, seg=24)
    for i in range(3):
        c = cube("rcut", (0.58, 0.09, 0.15), (0, 0, 0.42), (0, 0, math.radians(30 + i * 60)))
        boolean(tower, c)
    parts.append(tower)
    parts.append(lathe("rband", [(0.16, 0.23), (0.218, 0.25), (0.218, 0.295), (0.16, 0.295)], MAT_TRIM, seg=24))
    parts.append(cube("rchin", (0.17, 0.09, 0.10), (0, -0.115, 0.09), mat=MAT_MAIN, bev=0.012))
    return join_at_origin(parts, "helm_rook")


def make_helm_knight():
    parts = visor_base("knight", (1.02, 1.12, 1.0))
    parts.append(lathe("khelm", [(0.0, 0.05), (0.145, 0.06), (0.16, 0.16), (0.15, 0.30), (0.08, 0.36), (0.0, 0.37)], MAT_MAIN, seg=10, scale=(0.95, 1.18, 1.0)))
    parts.append(extrude_poly_x("ksnout", [(-0.08, 0.08), (-0.26, 0.13), (-0.23, 0.20), (-0.11, 0.23), (-0.06, 0.16)], 0.165, MAT_MAIN, 0.018))
    parts.append(extrude_poly_x("kcrest", [(0.02, 0.26), (-0.10, 0.35), (-0.12, 0.47), (-0.02, 0.56), (0.14, 0.50), (0.25, 0.36), (0.29, 0.18), (0.18, 0.21), (0.12, 0.32)], 0.068, MAT_TRIM, 0.015))
    for sx in (-1, 1):
        parts.append(cone("kear", 0.042, 0.0, 0.15, (sx * 0.075, 0.02, 0.40), (math.radians(-16), sx * math.radians(14), 0), verts=10, mat=MAT_TRIM))
    return join_at_origin(parts, "helm_knight")


def make_helm_bishop():
    parts = visor_base("bishop")
    mitre = lathe("bmitre", [(0.0, 0.06), (0.14, 0.08), (0.155, 0.20), (0.165, 0.30), (0.14, 0.40), (0.09, 0.48), (0.03, 0.53), (0.0, 0.54)], MAT_MAIN, seg=24, scale=(0.95, 1.05, 1.0))
    c = cube("bcut", (0.45, 0.036, 0.22), (0.0, -0.09, 0.37), (math.radians(-38), 0, 0))
    boolean(mitre, c)
    parts.append(mitre)
    parts.append(sphere("borb", 0.05, (0, 0, 0.565), sub=2, mat=MAT_GLOW))
    parts.append(lathe("bband", [(0.145, 0.21), (0.17, 0.21), (0.17, 0.25), (0.145, 0.25)], MAT_TRIM, seg=24))
    return join_at_origin(parts, "helm_bishop")


def make_helm_queen():
    parts = visor_base("queen")
    parts.append(lathe("qhead", [(0.0, 0.06), (0.135, 0.08), (0.15, 0.20), (0.135, 0.31), (0.06, 0.36), (0.0, 0.37)], MAT_MAIN, seg=24))
    parts.append(lathe("qcrown", [(0.135, 0.27), (0.155, 0.28), (0.21, 0.39), (0.19, 0.40), (0.14, 0.32)], MAT_TRIM, seg=24))
    for i in range(9):
        a = TAU * i / 9
        r = 0.208
        x, y = r * math.cos(a), r * math.sin(a)
        h = 0.145 if i % 3 == 0 else 0.10
        parts.append(cone("qspike", 0.028, 0.0, h, (x, y, 0.39 + h * 0.45), (math.sin(a) * 0.28, -math.cos(a) * 0.28, 0), verts=8, mat=MAT_TRIM))
        parts.append(sphere("qpearl", 0.026, (x * 1.12, y * 1.12, 0.41 + h * 0.8), sub=1, mat=MAT_GLOW))
    parts.append(sphere("qtop", 0.055, (0, 0, 0.44), sub=2, mat=MAT_GLOW))
    return join_at_origin(parts, "helm_queen")


def make_helm_king():
    """Majestic bearded imperial warhelm with spiked crown, glowing eyes & cross finial."""
    parts = [
        lathe("kbase", [(0.0, 0.06), (0.155, 0.08), (0.17, 0.22), (0.15, 0.35), (0.0, 0.39)], MAT_MAIN, seg=24),
        # Fierce brow & twin glowing eyes
        cube("kbrow", (0.22, 0.06, 0.048), (0, -0.15, 0.24), mat=MAT_TRIM, bev=0.008),
        sphere("keye_l", 0.028, (-0.065, -0.165, 0.195), scale=(1.2, 0.5, 0.7), sub=1, mat=MAT_GLOW),
        sphere("keye_r", 0.028, (0.065, -0.165, 0.195), scale=(1.2, 0.5, 0.7), sub=1, mat=MAT_GLOW),
        # Sculpted flowing royal beard (ArmorBeard material slot)
        cone("kbeard_c", 0.145, 0.03, 0.38, (0, -0.16, -0.05), (math.radians(-14), 0, 0), verts=12, mat=MAT_BEARD),
        cone("kbeard_l", 0.075, 0.02, 0.30, (-0.085, -0.14, -0.01), (math.radians(-14), math.radians(10), 0), verts=10, mat=MAT_BEARD),
        cone("kbeard_r", 0.075, 0.02, 0.30, (0.085, -0.14, -0.01), (math.radians(-14), math.radians(-10), 0), verts=10, mat=MAT_BEARD),
        cube("kmustache", (0.21, 0.07, 0.06), (0, -0.175, 0.125), mat=MAT_BEARD, bev=0.018),
        # Tall spiked imperial crown + cross finial
        lathe("kband", [(0.15, 0.28), (0.21, 0.31), (0.23, 0.43), (0.195, 0.44), (0.155, 0.33)], MAT_TRIM, seg=24),
        cube("karch1", (0.36, 0.048, 0.048), (0, 0, 0.45), mat=MAT_TRIM, bev=0.008),
        cube("karch2", (0.048, 0.36, 0.048), (0, 0, 0.45), mat=MAT_TRIM, bev=0.008),
        cube("kcrossV", (0.058, 0.058, 0.26), (0, 0, 0.59), mat=MAT_TRIM, bev=0.01),
        cube("kcrossH", (0.22, 0.058, 0.058), (0, 0, 0.62), mat=MAT_TRIM, bev=0.01),
        sphere("kgem", 0.038, (0, -0.034, 0.62), sub=1, mat=MAT_GLOW),
    ]
    for i in range(6):
        a = TAU * i / 6
        parts.append(cone("kspike", 0.032, 0.0, 0.13, (0.215 * math.cos(a), 0.215 * math.sin(a), 0.46), verts=8, mat=MAT_TRIM))
    return join_at_origin(parts, "helm_king")


# ---------------------------------------------------------------- weapons
def make_weapon_sword():
    parts = [
        cyl("grip", 0.025, 0.21, (0, 0, -0.01), verts=10, mat=MAT_TRIM),
        sphere("pommel", 0.044, (0, 0, -0.12), sub=1, mat=MAT_TRIM),
        cube("guard", (0.26, 0.048, 0.044), (0, 0, 0.10), mat=MAT_TRIM, bev=0.008),
        extrude_poly_y("blade", [(-0.048, 0.12), (0.048, 0.12), (0.036, 0.76), (0.0, 0.92), (-0.036, 0.76)], 0.026, MAT_MAIN, 0.006),
        cube("fuller", (0.02, 0.032, 0.50), (0, 0, 0.42), mat=MAT_GLOW, bev=0.003),
    ]
    return join_at_origin(parts, "weapon_sword")


def make_weapon_hammer():
    parts = [
        cyl("shaft", 0.028, 1.38, (0, 0, 0.34), verts=12, mat=MAT_TRIM),
        sphere("h_pommel", 0.052, (0, 0, -0.35), sub=1, mat=MAT_TRIM),
        cube("collar", (0.11, 0.11, 0.16), (0, 0, 0.98), mat=MAT_TRIM, bev=0.014),
        cube("head", (0.24, 0.56, 0.26), (0, 0, 0.98), mat=MAT_MAIN, bev=0.025),
        cube("face_f", (0.28, 0.065, 0.30), (0, -0.29, 0.98), mat=MAT_TRIM, bev=0.012),
        cube("face_b", (0.28, 0.065, 0.30), (0, 0.29, 0.98), mat=MAT_TRIM, bev=0.012),
        cube("glow_strip", (0.26, 0.30, 0.055), (0, 0, 0.98), mat=MAT_GLOW, bev=0.006),
        cone("top_spike", 0.065, 0.0, 0.24, (0, 0, 1.22), verts=8, mat=MAT_TRIM),
    ]
    return join_at_origin(parts, "weapon_hammer")


def make_weapon_lance():
    parts = [
        cyl("lgrip", 0.028, 0.28, (0, 0, -0.05), verts=12, mat=MAT_TRIM),
        cone("vamplate", 0.17, 0.055, 0.25, (0, 0, 0.19), verts=18, mat=MAT_TRIM),
        lathe("vrim", [(0.155, 0.06), (0.18, 0.06), (0.18, 0.098), (0.155, 0.098)], MAT_GLOW, seg=18),
        cone("lshaft", 0.075, 0.008, 1.7, (0, 0, 1.14), verts=10, mat=MAT_MAIN),
        cube("lfin1", (0.018, 0.15, 0.15), (0, 0, 0.42), mat=MAT_TRIM, bev=0.004),
        cone("ltip", 0.028, 0.0, 0.24, (0, 0, 2.02), verts=8, mat=MAT_GLOW),
    ]
    return join_at_origin(parts, "weapon_lance")


def make_weapon_staff():
    parts = [
        cyl("sshaft", 0.024, 1.48, (0, 0, 0.36), verts=12, mat=MAT_TRIM),
        cone("sbutt", 0.042, 0.0, 0.16, (0, 0, -0.44), (math.pi, 0, 0), verts=10, mat=MAT_TRIM),
        lathe("sring", [(0.11, 1.10), (0.145, 1.10), (0.145, 1.28), (0.11, 1.28)], MAT_TRIM, seg=18),
        cone("sprong_l", 0.032, 0.0, 0.28, (-0.13, 0, 1.38), (0, math.radians(-16), 0), verts=8, mat=MAT_TRIM),
        cone("sprong_r", 0.032, 0.0, 0.28, (0.13, 0, 1.38), (0, math.radians(16), 0), verts=8, mat=MAT_TRIM),
        sphere("sorb", 0.10, (0, 0, 1.29), scale=(0.85, 0.85, 1.25), sub=1, mat=MAT_GLOW),
    ]
    return join_at_origin(parts, "weapon_staff")


def make_weapon_greatsword():
    """Heavy boss greatsword with segmented glowing diamond rune notches down the blade."""
    parts = [
        cyl("ggrip", 0.030, 0.36, (0, 0, -0.02), verts=12, mat=MAT_TRIM),
        sphere("gpom", 0.056, (0, 0, -0.22), sub=1, mat=MAT_GLOW),
        extrude_poly_y("gwing", [(-0.30, 0.25), (-0.09, 0.12), (0.09, 0.12), (0.30, 0.25), (0.20, 0.20), (0.0, 0.16), (-0.20, 0.20)], 0.06, MAT_TRIM, 0.008),
        extrude_poly_y("gblade", [(-0.11, 0.16), (0.11, 0.16), (0.088, 1.22), (0.0, 1.50), (-0.088, 1.22)], 0.044, MAT_MAIN, 0.01),
    ]
    for z_pos in (0.34, 0.52, 0.70, 0.88, 1.06):
        parts.append(cube("grune", (0.052, 0.056, 0.052), (0, 0, z_pos), (0, math.radians(45), 0), mat=MAT_GLOW, bev=0.005))
    return join_at_origin(parts, "weapon_greatsword")


def make_weapon_royalsword():
    """Massive broad King's runic claymore matching the 1-Day boss blade."""
    parts = [
        cyl("rgrip", 0.034, 0.36, (0, 0, -0.02), verts=12, mat=MAT_TRIM),
        cube("rpom", (0.095, 0.095, 0.095), (0, 0, -0.22), (0, math.radians(45), 0), mat=MAT_TRIM, bev=0.014),
        cube("rguard", (0.44, 0.075, 0.075), (0, 0, 0.16), mat=MAT_TRIM, bev=0.012),
        sphere("rgem", 0.046, (0, -0.045, 0.16), sub=1, mat=MAT_GLOW),
        extrude_poly_y("rblade", [(-0.135, 0.19), (0.135, 0.19), (0.105, 1.32), (0.0, 1.62), (-0.105, 1.32)], 0.048, MAT_MAIN, 0.01),
    ]
    for z_pos in (0.38, 0.57, 0.76, 0.95, 1.14):
        parts.append(cube("rrune", (0.058, 0.06, 0.058), (0, 0, z_pos), (0, math.radians(45), 0), mat=MAT_GLOW, bev=0.005))
    return join_at_origin(parts, "weapon_royalsword")


# ---------------------------------------------------------------- shields & props
def make_shield_heater():
    pts = [(-0.26, 0.30), (0.26, 0.30), (0.24, -0.04), (0.0, -0.34), (-0.24, -0.04)]
    body = extrude_poly_y("sh_body", pts, 0.048, MAT_MAIN, 0.014)
    rim = extrude_poly_y("sh_rim", [(-0.285, 0.32), (0.285, 0.32), (0.265, -0.05), (0.0, -0.37), (-0.265, -0.05)], 0.032, MAT_TRIM, 0.01)
    rim.location = (0, 0.015, 0)
    boss = sphere("sh_boss", 0.072, (0, -0.032, 0.04), scale=(1.0, 0.6, 1.0), sub=2, mat=MAT_GLOW)
    return join_at_origin([body, rim, boss, cube("cv", (0.05, 0.025, 0.52), (0, -0.03, 0.02), mat=MAT_TRIM, bev=0.005), cube("ch", (0.38, 0.025, 0.05), (0, -0.03, 0.09), mat=MAT_TRIM, bev=0.005)], "shield_heater")


def make_shield_tower():
    pts = [(-0.28, 0.46), (0.28, 0.46), (0.28, -0.40), (0.16, -0.48), (-0.16, -0.48), (-0.28, -0.40)]
    body = extrude_poly_y("st_body", pts, 0.062, MAT_MAIN, 0.016)
    rim = extrude_poly_y("st_rim", [(-0.305, 0.485), (0.305, 0.485), (0.305, -0.41), (0.17, -0.505), (-0.17, -0.505), (-0.305, -0.41)], 0.038, MAT_TRIM, 0.012)
    rim.location = (0, 0.02, 0)
    return join_at_origin([body, rim, cube("st_core", (0.075, 0.036, 0.66), (0, -0.038, 0.0), mat=MAT_GLOW, bev=0.008), cube("st_cross", (0.48, 0.042, 0.085), (0, -0.036, 0.08), mat=MAT_TRIM, bev=0.01)], "shield_tower")


def make_shield_checker():
    """Iconic round emerald-and-ivory checkered chessboard buckler shield facing -Y (glTF +Z)."""
    r = 0.34
    rim = lathe("sc_rim", [(r - 0.04, -0.03), (r + 0.025, -0.03), (r + 0.025, 0.04), (r - 0.04, 0.04)], MAT_TRIM, seg=32)
    rim.rotation_euler = (math.radians(90), 0, 0)
    add_box_uv(rim, scale=2.0)

    back = lathe("sc_back", [(0.0, 0.0), (r - 0.02, 0.0), (r - 0.02, 0.035), (0.0, 0.035)], MAT_MAIN, seg=32)
    back.rotation_euler = (math.radians(90), 0, 0)
    add_box_uv(back, scale=2.0)

    # Planar-UV front face disc (0..1 UVs facing -Y in Blender / +Z in glTF)
    bm = bmesh.new()
    center = bm.verts.new((0, -0.042, 0))
    ring = [bm.verts.new(((r - 0.025) * math.cos(TAU * i / 32), -0.042, (r - 0.025) * math.sin(TAU * i / 32))) for i in range(32)]
    for i in range(32):
        k = (i + 1) % 32
        bm.faces.new((center, ring[i], ring[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    face = link("sc_face", bm, MAT_SHIELD_FACE)
    # Assign exact 0..1 planar UVs BEFORE joining
    me = face.data
    bm2 = bmesh.new()
    bm2.from_mesh(me)
    uv_layer = bm2.loops.layers.uv.verify()
    d = (r - 0.025) * 2.0
    for f in bm2.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x / d, 0.5 + co.z / d)
    bm2.to_mesh(me)
    bm2.free()

    # Keep face UVs intact by setting apply_box_uv=False!
    return join_at_origin([rim, back, face], "shield_checker", apply_box_uv=False)


def make_magic_halo():
    parts = []
    r = 0.54
    for i in range(8):
        a = TAU * i / 8
        x, z = r * math.cos(a), r * math.sin(a)
        parts.append(cube("hseg", (0.24, 0.036, 0.048), (x, 0, z), (0, a + math.pi / 2, 0), mat=MAT_TRIM, bev=0.006))
        rune = cone("hrune", 0.042, 0.0, 0.17, (x * 1.18, 0, z * 1.18), (0, math.pi / 2 - a, 0), verts=6, mat=MAT_GLOW)
        parts.append(rune)
    return join_at_origin(parts, "magic_halo")


def make_obelisk():
    parts = [
        lathe("ob_base", [(0.0, 0.0), (0.64, 0.0), (0.60, 0.18), (0.46, 0.24), (0.44, 0.36), (0.0, 0.36)], MAT_TRIM, seg=8),
        lathe("ob_shaft", [(0.0, 0.36), (0.36, 0.36), (0.25, 1.66), (0.0, 1.72)], MAT_MAIN, seg=8),
        lathe("ob_band1", [(0.34, 0.68), (0.355, 0.68), (0.345, 0.78), (0.33, 0.78)], MAT_GLOW, seg=8),
        lathe("ob_band2", [(0.295, 1.24), (0.31, 1.24), (0.30, 1.34), (0.285, 1.34)], MAT_GLOW, seg=8),
        sphere("ob_crystal", 0.185, (0, 0, 1.98), scale=(0.82, 0.82, 1.55), sub=1, mat=MAT_GLOW),
    ]
    return join_at_origin(parts, "obelisk")


def make_shard():
    s = sphere("shard", 0.16, (0, 0, 0), scale=(1.0, 0.55, 1.45), sub=1, mat=MAT_MAIN)
    autosmooth(s, 0.2)
    add_box_uv(s, scale=2.0)
    return s


def build_all():
    reset()
    objs = [
        make_torso(),
        make_pauldron(),
        make_pauldron_brazier(),
        make_arm(),
        make_leg(),
        make_cape(),
        make_scarf(),
        make_king_starburst(),
        make_helm_pawn(),
        make_helm_rook(),
        make_helm_knight(),
        make_helm_bishop(),
        make_helm_queen(),
        make_helm_king(),
        make_weapon_sword(),
        make_weapon_hammer(),
        make_weapon_lance(),
        make_weapon_staff(),
        make_weapon_greatsword(),
        make_weapon_royalsword(),
        make_shield_heater(),
        make_shield_tower(),
        make_shield_checker(),
        make_magic_halo(),
        make_obelisk(),
        make_shard(),
    ]
    export(os.path.join(OUT, "warriors.glb"), objs)

    rows = [objs[:8], objs[8:14], objs[14:20], objs[20:]]
    for r_idx, row in enumerate(rows):
        z = (1.5 - r_idx) * 1.65
        for c_idx, o in enumerate(row):
            x = (c_idx - (len(row) - 1) / 2.0) * 1.35
            o.location = (x, 0, z)
    preview(os.path.join(OUT, "_preview_warriors.png"), (0, -13.0, 1.4), (0, 0, 0.1), 40)


if __name__ == "__main__":
    build_all()
    print("WARRIORS UPGRADED DONE")
