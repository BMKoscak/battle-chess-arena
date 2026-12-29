"""
Upgraded procedural asset generator for Battle Chess Arena ("1-Day Build" aesthetic).
Run headless:
  blender -b --factory-startup -P make_assets.py -- <output_dir>
Produces: pieces.glb, board.glb, parlor.glb, arena.glb (+ temporary _preview_*.png)
Coordinate mapping (export_yup=True): Blender (x, y, z) -> Three.js (x, z, -y)
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.dirname(__file__)
os.makedirs(OUT, exist_ok=True)
random.seed(11)
TAU = math.tau


# ---------------------------------------------------------------- helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def apply_tf(o, loc=False):
    activate(o)
    bpy.ops.object.transform_apply(location=loc, rotation=True, scale=True)


def material(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0):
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


def set_mat(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)


def add_box_uv(o, scale=1.0):
    """Fast deterministic triplanar/box UV projection via bmesh."""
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


def add_planar_uv_xy(o, size):
    """Planar 0..1 UVs mapped across XY centered at (0,0)."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    inv = 1.0 / max(1e-6, size)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x * inv, 0.5 + co.y * inv)
    bm.to_mesh(me)
    bm.free()


def add_planar_uv_xz_front(o, width, height, cx=0.0, cz=0.0):
    """Planar 0..1 UVs for a front-facing (-Y in Blender / +Z in glTF) surface."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = 0.5 + (co.x - cx) / max(1e-6, width)
            v = 0.5 + (co.z - cz) / max(1e-6, height)
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(me)
    bm.free()


def link(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def lathe(name, prof, seg=64, closed=False):
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(TAU * j / seg), r * math.sin(TAU * j / seg), z)) for j in range(seg)])
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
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
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(name, bm)


def make_uv_disc_front(name, radius, seg=48, loc=(0, 0, 0)):
    """Circular disc facing -Y in Blender (+Z in glTF) with exact 0..1 upright UVs."""
    bm = bmesh.new()
    center = bm.verts.new((0, 0, 0))
    ring = [bm.verts.new((radius * math.cos(TAU * i / seg), 0, radius * math.sin(TAU * i / seg))) for i in range(seg)]
    for i in range(seg):
        k = (i + 1) % seg
        bm.faces.new((center, ring[i], ring[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Force face normal toward -Y
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    o = link(name, bm)
    add_planar_uv_xz_front(o, radius * 2.0, radius * 2.0, 0.0, 0.0)
    o.location = loc
    return o


def autosmooth(o, angle=0.6):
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


def cube(name, size, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    apply_tf(o)
    return o


def cyl(name, r, h, loc=(0, 0, 0), verts=32, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    return o


def cone(name, r1, r2, h, loc=(0, 0, 0), verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    return o


def sphere(name, r, loc=(0, 0, 0), sub=2, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    apply_tf(o)
    return o


def join(objs, name, apply_loc=False):
    for o in objs:
        apply_tf(o, loc=apply_loc)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    return o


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


def bevel(o, width=0.02, seg=2):
    m = o.modifiers.new("bev", "BEVEL")
    m.width = width
    m.segments = seg
    m.limit_method = "ANGLE"
    activate(o)
    bpy.ops.object.modifier_apply(modifier=m.name)


def arc(cx, cz, r, a0, a1, n):
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        pts.append((max(0.0, cx + r * math.cos(a)), cz + r * math.sin(a)))
    return pts


def export(path, objs=None):
    if objs:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=bool(objs),
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
    )
    print("EXPORTED", path)


def preview(path, cam_loc, look_at, lens=42, res=(1280, 680)):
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


# ---------------------------------------------------------------- pieces
def base_profile(r=0.33):
    return [
        (0, 0), (r, 0), (r, 0.045), (r - 0.015, 0.068), (r - 0.055, 0.088),
        (r - 0.048, 0.105), (r - 0.068, 0.125), (r - 0.105, 0.155),
    ]


def make_pawn():
    p = base_profile(0.3) + [(0.15, 0.2), (0.11, 0.3), (0.088, 0.4), (0.175, 0.42), (0.175, 0.455), (0.09, 0.48)]
    p += arc(0, 0.6, 0.138, -62, 90, 14)
    return lathe("pawn", p, seg=48)


def make_rook():
    p = base_profile(0.34) + [
        (0.23, 0.2), (0.205, 0.35), (0.195, 0.54), (0.225, 0.58), (0.295, 0.62), (0.295, 0.66),
        (0.275, 0.68), (0.275, 0.86), (0.2, 0.86), (0.2, 0.77), (0, 0.77),
    ]
    o = lathe("rook", p, seg=48)
    for i in range(3):
        c = cube("cut", (0.7, 0.11, 0.2), (0, 0, 0.88), (0, 0, math.radians(30 + i * 60)))
        boolean(o, c)
    return o


def make_knight():
    b = lathe("knight", base_profile(0.34) + [(0.22, 0.22), (0.195, 0.29), (0.235, 0.32), (0.235, 0.365), (0, 0.365)], seg=48)
    pts = [
        (0.21, 0.30), (0.26, 0.54), (0.21, 0.77), (0.10, 0.91), (-0.01, 0.97), (-0.11, 0.91),
        (-0.22, 0.79), (-0.34, 0.67), (-0.38, 0.59), (-0.31, 0.52), (-0.16, 0.55),
        (-0.08, 0.46), (-0.17, 0.30),
    ]
    t = 0.24
    bm = bmesh.new()
    vs = [bm.verts.new((-t / 2, y, z)) for (y, z) in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in r["geom"] if isinstance(e, bmesh.types.BMVert)], vec=(t, 0, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    head = link("head", bm)
    bevel(head, 0.036, 3)

    # Sculpted notched mane ridge
    mane_parts = []
    for idx in range(5):
        f_t = idx / 4.0
        my = 0.24 - f_t * 0.12
        mz = 0.46 + f_t * 0.42
        m = cube("mane_tuft", (0.075, 0.14, 0.11), (0, my, mz), (math.radians(-22 - f_t * 16), 0, 0))
        bevel(m, 0.015, 2)
        mane_parts.append(m)
    ears = [cone("ear", 0.048, 0.0, 0.15, (sx * 0.062, 0.0, 1.01), 12, (math.radians(-16), sx * math.radians(12), 0)) for sx in (-1, 1)]
    eyes = [sphere("eye", 0.034, (sx * 0.115, -0.16, 0.78), 2) for sx in (-1, 1)]
    nostrils = [sphere("nos", 0.024, (sx * 0.08, -0.36, 0.62), 1) for sx in (-1, 1)]
    return join([b, head] + mane_parts + ears + eyes + nostrils, "knight", apply_loc=True)


def make_bishop():
    p = base_profile(0.32) + [(0.19, 0.2), (0.14, 0.35), (0.11, 0.52), (0.195, 0.55), (0.195, 0.59), (0.1, 0.61)]
    p += [(0.125, 0.66), (0.155, 0.72), (0.16, 0.78), (0.142, 0.85), (0.1, 0.91), (0.05, 0.96), (0, 0.98)]
    o = lathe("bishop", p, seg=48)
    c = cube("cut", (0.4, 0.036, 0.3), (0.08, 0, 0.84), (0, math.radians(-40), 0))
    boolean(o, c)
    ball = sphere("ball", 0.046, (0, 0, 1.015), 2)
    return join([o, ball], "bishop", apply_loc=True)


def make_queen():
    p = base_profile(0.35) + [(0.21, 0.2), (0.15, 0.4), (0.11, 0.66), (0.215, 0.7), (0.215, 0.74), (0.12, 0.76)]
    p += [(0.15, 0.82), (0.215, 0.91), (0.215, 0.935), (0.15, 0.935), (0.1, 0.965), (0, 0.975)]
    o = lathe("queen", p, seg=48)
    spikes = [sphere("spike", 0.04, (0.205 * math.cos(TAU * i / 9), 0.205 * math.sin(TAU * i / 9), 0.96), 2) for i in range(9)]
    top = sphere("top", 0.06, (0, 0, 1.035), 2)
    return join([o, top] + spikes, "queen", apply_loc=True)


def make_king():
    p = base_profile(0.36) + [(0.22, 0.2), (0.16, 0.42), (0.12, 0.7), (0.225, 0.74), (0.225, 0.78), (0.13, 0.8)]
    p += [(0.175, 0.88), (0.205, 0.96), (0.205, 0.99), (0.12, 1.0), (0.06, 1.02), (0, 1.02)]
    o = lathe("king", p, seg=48)
    v = cube("crossV", (0.065, 0.065, 0.26), (0, 0, 1.14))
    h = cube("crossH", (0.2, 0.065, 0.065), (0, 0, 1.17))
    bevel(v, 0.012, 2)
    bevel(h, 0.012, 2)
    return join([o, v, h], "king", apply_loc=True)


def build_pieces():
    reset()
    mat_piece = material("PieceIvory", (0.9, 0.84, 0.72), 0.28)
    objs = [make_pawn(), make_rook(), make_knight(), make_bishop(), make_queen(), make_king()]
    for o in objs:
        set_mat(o, mat_piece)
        autosmooth(o)
        add_box_uv(o, scale=1.35)
        o.location = (0, 0, 0)
    export(os.path.join(OUT, "pieces.glb"), objs)
    for i, o in enumerate(objs):
        o.location = ((i - 2.5) * 0.82, 0, 0)
    preview(os.path.join(OUT, "_preview_pieces.png"), (0, -5.2, 1.8), (0, 0, 0.5), 55)


# ---------------------------------------------------------------- board
def build_board():
    reset()
    wood = material("BoardWood", (0.20, 0.11, 0.06), 0.42)
    gold = material("BoardGold", (0.86, 0.65, 0.24), 0.22, 1.0)

    slab = cube("BoardSlab", (9.6, 9.6, 0.5), (0, 0, -0.35))
    bevel(slab, 0.065, 3)
    add_box_uv(slab, scale=0.35)
    set_mat(slab, wood)

    # Inner brass rim framing the 8x8 tiles (top at y = -0.01 in glTF)
    trims = [
        cube("t1", (8.34, 0.16, 0.12), (0, 4.08, -0.07)),
        cube("t2", (8.34, 0.16, 0.12), (0, -4.08, -0.07)),
        cube("t3", (0.16, 8.34, 0.12), (4.08, 0, -0.07)),
        cube("t4", (0.16, 8.34, 0.12), (-4.08, 0, -0.07)),
    ]
    # 4 ornate corner brass clasps
    for sx in (-1, 1):
        for sy in (-1, 1):
            cl = cube("clasp", (0.68, 0.68, 0.14), (sx * 4.52, sy * 4.52, -0.14))
            bevel(cl, 0.025, 2)
            trims.append(cl)
    trim = join(trims, "BoardTrim", apply_loc=True)
    add_box_uv(trim, scale=0.5)
    set_mat(trim, gold)

    # 4 low carved corner brass/wood feet so the board rests on the study table (z = -0.60..-0.68)
    feet = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            f = lathe("foot", [(0, -0.68), (0.58, -0.68), (0.56, -0.64), (0.46, -0.60), (0, -0.60)], seg=16)
            f.location = (sx * 4.05, sy * 4.05, 0)
            feet.append(f)
    foot = join(feet, "BoardFoot", apply_loc=True)
    add_box_uv(foot, scale=0.6)
    set_mat(foot, gold)

    export(os.path.join(OUT, "board.glb"))


# ---------------------------------------------------------------- parlor (board surroundings)
def build_parlor():
    reset()
    walnut = material("TableWalnut", (0.22, 0.12, 0.07), 0.36)
    dark_oak = material("WallOak", (0.14, 0.09, 0.06), 0.65)
    brass = material("Brass", (0.85, 0.64, 0.24), 0.24, 0.96)
    wax = material("Wax", (0.94, 0.89, 0.78), 0.52)
    flame = material("CandleFlame", (1.0, 0.62, 0.18), 0.4, 0.0, (1.0, 0.58, 0.14), 8.0)
    dial_mat = material("ClockDial", (0.95, 0.9, 0.76), 0.35, 0.0, (1.0, 0.88, 0.62), 0.9)
    book_mats = [
        material("BookCrimson", (0.42, 0.09, 0.09), 0.78),
        material("BookForest", (0.09, 0.25, 0.16), 0.78),
        material("BookNavy", (0.10, 0.16, 0.34), 0.78),
        material("BookLeather", (0.32, 0.20, 0.11), 0.72),
    ]

    # Wide mahogany tabletop flush at glTF y = -0.68 (Blender z = -0.68)
    table = cube("StudyTable", (36.0, 26.0, 0.6), (0, 1.0, -0.98))
    bevel(table, 0.09, 2)
    add_box_uv(table, scale=0.14)
    set_mat(table, walnut)

    # 3 clusters of pillar candles on brass saucers flanking the board
    candle_clusters = [
        (-5.85, 2.35, [(0, 0, 1.25, 0.26), (0.36, -0.18, 0.82, 0.22), (-0.28, -0.26, 0.58, 0.19)]),
        (-4.55, 4.15, [(0, 0, 0.95, 0.23), (0.3, 0.2, 0.64, 0.18)]),
        (5.9, -1.8, [(0, 0, 1.15, 0.25), (-0.34, 0.22, 0.74, 0.20), (0.28, 0.24, 0.54, 0.18)]),
    ]
    wax_parts = []
    brass_parts = []
    flame_parts = []
    for cx, cy, items in candle_clusters:
        saucer = lathe("saucer", [(0, -0.68), (0.72, -0.68), (0.78, -0.60), (0.64, -0.58), (0, -0.62)], seg=24)
        saucer.location = (cx, cy, 0)
        brass_parts.append(saucer)
        for ox, oy, h, r in items:
            c = cyl("candle", r, h, (cx + ox, cy + oy, -0.64 + h * 0.5), verts=20)
            wax_parts.append(c)
            fl = cone("cflame", 0.085, 0.0, 0.30, (cx + ox, cy + oy, -0.64 + h + 0.19), verts=10)
            flame_parts.append(fl)

    # Vintage wooden dual-dial mechanical chess clock at glTF (0, -0.68, -6.2) -> Blender (0, 6.2, -0.68)
    clock_body = cube("clock_body", (3.2, 1.15, 1.65), (0, 6.2, 0.145))
    bevel(clock_body, 0.09, 3)
    clock_base = cube("clock_base", (3.48, 1.38, 0.24), (0, 6.2, -0.56))
    bevel(clock_base, 0.04, 2)
    tclock = join([clock_body, clock_base], "TableClock", apply_loc=True)
    add_box_uv(tclock, scale=0.45)
    set_mat(tclock, walnut)

    for sx in (-0.82, 0.82):
        # Brass bezel facing -Y (glTF +Z)
        bezel = lathe("bezel", [(0.56, 0.0), (0.67, 0.0), (0.67, 0.10), (0.56, 0.10)], seg=32)
        bezel.rotation_euler = (math.radians(90), 0, 0)
        bezel.location = (sx, 5.64, 0.18)
        brass_parts.append(bezel)
        # Top brass plunger button
        plunger = cyl("plunger", 0.14, 0.22, (sx, 6.2, 1.07), verts=18)
        brass_parts.append(plunger)

    dial_l = make_uv_disc_front("TableClockDialL", 0.56, 36, (-0.82, 5.59, 0.18))
    dial_r = make_uv_disc_front("TableClockDialR", 0.56, 36, (0.82, 5.59, 0.18))
    set_mat(dial_l, dial_mat)
    set_mat(dial_r, dial_mat)

    candles = join(wax_parts, "Candles", apply_loc=True)
    add_box_uv(candles, scale=1.2)
    set_mat(candles, wax)

    brass_obj = join(brass_parts, "ParlorBrass", apply_loc=True)
    add_box_uv(brass_obj, scale=0.8)
    set_mat(brass_obj, brass)

    flames = join(flame_parts, "CandleFlames", apply_loc=True)
    set_mat(flames, flame)

    # Dark timber library wall & bookshelves behind the table (glTF z = -12.5 -> Blender y = 12.5)
    wall_parts = [
        cube("back_wall", (38.0, 0.8, 16.0), (0, 12.8, 6.5)),
        cube("side_l", (0.8, 22.0, 16.0), (-16.0, 2.0, 6.5)),
        cube("side_r", (0.8, 22.0, 16.0), (16.0, 2.0, 6.5)),
    ]
    # Bookshelf frame & shelves
    for sx in (-8.2, 8.2):
        wall_parts.append(cube("upright_l", (0.35, 1.6, 11.0), (sx - 3.6, 11.8, 4.6)))
        wall_parts.append(cube("upright_r", (0.35, 1.6, 11.0), (sx + 3.6, 11.8, 4.6)))
        for sh_z in (0.4, 2.2, 4.0, 5.8, 7.6):
            wall_parts.append(cube("shelf", (7.4, 1.5, 0.24), (sx, 11.8, sh_z)))
    backdrop = join(wall_parts, "StudyBackdrop", apply_loc=True)
    add_box_uv(backdrop, scale=0.18)
    set_mat(backdrop, dark_oak)

    # Staggered books on the shelves
    books = []
    for sx in (-8.2, 8.2):
        for sh_z in (0.52, 2.32, 4.12, 5.92):
            bx = sx - 3.1
            while bx < sx + 3.0:
                bw = random.uniform(0.24, 0.42)
                bh = random.uniform(1.05, 1.52)
                bd = random.uniform(0.75, 1.05)
                b = cube("book", (bw, bd, bh), (bx + bw * 0.5, 11.75 + random.uniform(-0.12, 0.12), sh_z + bh * 0.5))
                set_mat(b, random.choice(book_mats))
                books.append(b)
                bx += bw + random.uniform(0.02, 0.08)
    books_obj = join(books, "LibraryBooks", apply_loc=True)
    add_box_uv(books_obj, scale=0.6)

    export(os.path.join(OUT, "parlor.glb"))
    preview(os.path.join(OUT, "_preview_parlor.png"), (0, -13.5, 7.8), (0, 1.5, 0.4), 38)


# ---------------------------------------------------------------- arena (Grand Clockwork Chess Hall)
def build_gear(name, radius, teeth, thickness, loc, mat):
    """Builds a toothed brass gear centered strictly at local (0,0,0) and positioned via obj.location."""
    parts = []
    # Outer rim ring
    rim = lathe("rim", [
        (radius * 0.66, -thickness * 0.5),
        (radius * 0.88, -thickness * 0.5),
        (radius * 0.88, thickness * 0.5),
        (radius * 0.66, thickness * 0.5),
    ], seg=max(24, teeth * 2), closed=True)
    parts.append(rim)
    # Hub
    parts.append(cyl("hub", radius * 0.24, thickness * 1.45, (0, 0, 0), verts=20))
    # 6 spokes
    for i in range(6):
        a = TAU * i / 6
        parts.append(cube("spoke", (radius * 0.68, radius * 0.11, thickness * 0.72), (0, 0, 0), (0, 0, a)))
    # Teeth
    tooth_w = TAU * radius * 0.88 / teeth * 0.48
    tooth_h = radius * 0.19
    for i in range(teeth):
        a = TAU * i / teeth
        tx = (radius * 0.88 + tooth_h * 0.42) * math.cos(a)
        ty = (radius * 0.88 + tooth_h * 0.42) * math.sin(a)
        parts.append(cube("tooth", (tooth_h, tooth_w, thickness * 0.92), (tx, ty, 0), (0, 0, a)))
    g = join(parts, name, apply_loc=True)
    # Rotate so gear face points toward -Y in Blender (+Z in glTF), i.e., local Z becomes Blender -Y
    g.rotation_euler = (math.radians(90), 0, 0)
    add_box_uv(g, scale=0.35)
    set_mat(g, mat)
    autosmooth(g, 0.55)
    g.location = loc  # IMPORTANT: keep location unapplied so Three.js can rotate around gear's own axis!
    return g


def build_statue_piece(kind, loc, scale_f, mat):
    """Giant monumental chess piece silhouettes looming beyond the colonnade."""
    if kind == "rook":
        p = [(0, 0), (0.36, 0), (0.33, 0.14), (0.24, 0.2), (0.21, 0.6), (0.3, 0.68), (0.28, 0.9), (0.2, 0.9), (0.2, 0.78), (0, 0.78)]
        o = lathe("s_rook", p, seg=24)
    elif kind == "bishop":
        p = [(0, 0), (0.34, 0), (0.28, 0.14), (0.14, 0.55), (0.20, 0.62), (0.16, 0.86), (0.06, 1.0), (0, 1.06)]
        o = lathe("s_bishop", p, seg=24)
    elif kind == "queen":
        p = [(0, 0), (0.36, 0), (0.29, 0.16), (0.14, 0.7), (0.22, 0.78), (0.22, 0.98), (0.1, 1.06), (0, 1.12)]
        o = lathe("s_queen", p, seg=24)
    else:
        p = [(0, 0), (0.32, 0), (0.26, 0.14), (0.11, 0.45), (0.18, 0.49), (0.14, 0.68), (0, 0.74)]
        o = lathe("s_pawn", p, seg=24)
    o.scale = (scale_f, scale_f, scale_f)
    o.location = loc
    apply_tf(o)
    set_mat(o, mat)
    autosmooth(o, 0.55)
    return o


def build_arena():
    reset()
    marble_floor = material("ArenaMarble", (0.78, 0.75, 0.70), 0.22)
    stone = material("CastleStone", (0.34, 0.31, 0.30), 0.82)
    dark_marble = material("DarkMarble", (0.18, 0.16, 0.20), 0.35)
    marble = material("ColMarble", (0.82, 0.79, 0.74), 0.32)
    brass = material("ClockBrass", (0.86, 0.63, 0.22), 0.24, 0.95)
    flame = material("ArenaFlame", (1.0, 0.55, 0.12), 0.4, 0.0, (1.0, 0.5, 0.08), 8.0)
    win_glow = material("WindowGlow", (1.0, 0.76, 0.42), 0.3, 0.0, (1.0, 0.70, 0.34), 4.0)
    banner_mat = material("RoyalBanner", (0.58, 0.08, 0.08), 0.72)
    dial_mat = material("GiantClockDial", (0.96, 0.9, 0.74), 0.35, 0.0, (1.0, 0.86, 0.58), 2.0)

    # Wide circular marble arena floor (r=14.2, top y=0.0, planar UVs 0..1)
    floor = lathe("ArenaFloor", [(0, -0.45), (14.2, -0.45), (14.2, 0.0), (0, 0.0)], seg=96)
    add_planar_uv_xy(floor, 28.4)
    set_mat(floor, marble_floor)

    # Carved stepped balustrade parapet rim
    rim_parts = [
        lathe("rim_ring", [(13.0, -0.2), (14.45, -0.2), (14.45, 0.42), (13.6, 0.42), (13.6, 0.28), (13.0, 0.28)], seg=96, closed=True),
        lathe("rim_rail", [(13.42, 1.05), (14.32, 1.05), (14.32, 1.24), (13.42, 1.24)], seg=96, closed=True),
    ]
    for i in range(48):
        a = TAU * i / 48
        if abs(math.sin(a)) < 0.14:
            continue
        bx, by = 13.86 * math.cos(a), 13.86 * math.sin(a)
        rim_parts.append(cyl("baluster", 0.09, 0.66, (bx, by, 0.74), verts=10))
    rim = join(rim_parts, "ArenaRim", apply_loc=True)
    add_box_uv(rim, scale=0.35)
    set_mat(rim, marble)
    autosmooth(rim, 0.5)

    # 16 fluted classical marble columns around r=14.6 + architrave
    col_parts = []
    for i in range(16):
        a = TAU * i / 16
        x, y = 14.6 * math.cos(a), 14.6 * math.sin(a)
        col_parts.append(cube("cbase", (1.25, 1.25, 0.65), (x, y, 0.32)))
        col_parts.append(cyl("cshaft", 0.42, 8.2, (x, y, 4.75), verts=18))
        col_parts.append(cube("ccap", (1.3, 1.3, 0.55), (x, y, 9.0)))
    col_parts.append(lathe("architrave", [(13.9, 9.25), (15.4, 9.25), (15.4, 10.1), (13.9, 10.1)], seg=96, closed=True))
    pillars = join(col_parts, "Pillars", apply_loc=True)
    add_box_uv(pillars, scale=0.22)
    set_mat(pillars, marble)
    autosmooth(pillars, 0.5)

    # Crenellated medieval castle parapet walls (r=16.0..17.6) + glowing cathedral arched windows
    wall_parts = []
    win_parts = []
    wall_segs = 12
    for i in range(wall_segs):
        a = TAU * i / wall_segs
        wx, wy = 16.4 * math.cos(a), 16.4 * math.sin(a)
        # Skip wall openings behind the giant clocks AND on the camera-facing front side
        if (0.6 < a < 2.55) or (3.85 < a < 5.58):
            continue
        w = cube("cwall", (5.4, 1.1, 7.2), (wx, wy, 3.6), (0, 0, a + math.pi / 2))
        wall_parts.append(w)
        # Battlement merlons
        for m_off in (-1.9, 0.0, 1.9):
            mx = wx + m_off * math.cos(a + math.pi / 2)
            my = wy + m_off * math.sin(a + math.pi / 2)
            wall_parts.append(cube("merlon", (1.1, 1.25, 1.25), (mx, my, 7.8), (0, 0, a + math.pi / 2)))
        # Glowing arched cathedral window set slightly inward
        gx, gy = 15.72 * math.cos(a), 15.72 * math.sin(a)
        pane = cube("wpane", (1.85, 0.16, 4.4), (gx, gy, 4.4), (0, 0, a + math.pi / 2))
        top_arch = cyl("warch", 0.925, 0.16, (gx, gy, 6.6), verts=18, rot=(math.radians(90), 0, a + math.pi / 2))
        win_parts += [pane, top_arch]
    # Dark back wall behind the giant clocks (Blender y = 16.6 -> glTF z = -16.6)
    wall_parts.append(cube("clock_back", (28.0, 1.6, 13.0), (0, 16.8, 6.2)))
    walls = join(wall_parts, "CastleWalls", apply_loc=True)
    add_box_uv(walls, scale=0.2)
    set_mat(walls, stone)

    windows = join(win_parts, "WindowGlow", apply_loc=True)
    set_mat(windows, win_glow)

    # 4 colossal monumental chess piece silhouettes looming beyond the colonnade
    statues = [
        build_statue_piece("rook", (-13.5, 13.0, -0.5), 11.5, dark_marble),
        build_statue_piece("bishop", (13.8, 12.8, -0.5), 11.0, dark_marble),
        build_statue_piece("queen", (-16.2, -5.5, -0.5), 11.8, dark_marble),
        build_statue_piece("pawn", (16.2, -5.0, -0.5), 11.0, dark_marble),
    ]
    statue_obj = join(statues, "ColossalStatues", apply_loc=True)
    add_box_uv(statue_obj, scale=0.14)
    set_mat(statue_obj, dark_marble)

    # Two huge ornate brass-bezeled wall clocks at glTF (±5.0, 5.6, -14.0) -> Blender (±5.0, +14.0, 5.6)
    cframe_parts = []
    for sx in (-5.0, 5.0):
        ring = lathe("gbezel", [(3.18, 0.0), (3.62, 0.0), (3.62, 0.48), (3.18, 0.48)], seg=48)
        ring.rotation_euler = (math.radians(90), 0, 0)
        ring.location = (sx, 14.05, 5.6)
        cframe_parts.append(ring)
        # Ornate outer crown ticks
        for k in range(12):
            ka = TAU * k / 12
            kx = sx + 3.74 * math.cos(ka)
            kz = 5.6 + 3.74 * math.sin(ka)
            cframe_parts.append(cube("ctick", (0.22, 0.35, 0.42), (kx, 13.9, kz), (0, ka + math.pi / 2, 0)))
    gframe = join(cframe_parts, "GiantClockFrame", apply_loc=True)
    add_box_uv(gframe, scale=0.25)
    set_mat(gframe, brass)

    face_l = make_uv_disc_front("GiantClockFaceL", 3.22, 48, (-5.0, 13.86, 5.6))
    face_r = make_uv_disc_front("GiantClockFaceR", 3.22, 48, (5.0, 13.86, 5.6))
    set_mat(face_l, dial_mat)
    set_mat(face_r, dial_mat)

    # 3 separate spinning toothed brass gears behind the arena (keep location unapplied!)
    # glTF (-8.8, 5.2, -15.4), (0, 7.6, -15.8), (8.8, 4.6, -15.4) -> Blender (x, +y, z)
    build_gear("ClockGear1", 4.1, 16, 0.55, (-8.8, 15.4, 5.2), brass)
    build_gear("ClockGear2", 5.2, 20, 0.62, (0.0, 15.8, 7.6), brass)
    build_gear("ClockGear3", 3.6, 14, 0.50, (8.8, 15.4, 4.6), brass)

    # 6 tall ornate 3-branch brass floor candelabras around r=11.6
    cand_parts = []
    fl_parts = []
    for i in range(6):
        a = TAU * (i + 0.5) / 6
        cx, cy = 11.6 * math.cos(a), 11.6 * math.sin(a)
        cand_parts.append(lathe("cand_base", [(0, 0), (0.62, 0), (0.55, 0.14), (0.28, 0.36), (0.14, 0.5), (0, 0.5)], seg=16))
        cand_parts[-1].location = (cx, cy, 0)
        cand_parts.append(cyl("cand_stem", 0.08, 2.55, (cx, cy, 1.72), verts=14))
        # Cross arms for 3 candles
        tx, ty = math.cos(a + math.pi / 2), math.sin(a + math.pi / 2)
        cand_parts.append(cube("cand_arm", (1.28, 0.09, 0.09), (cx, cy, 2.75), (0, 0, a + math.pi / 2)))
        for off, h_add in ((-0.56, 0.0), (0.0, 0.34), (0.56, 0.0)):
            px, py = cx + tx * off, cy + ty * off
            pz = 2.86 + h_add
            cand_parts.append(cone("bowl", 0.07, 0.19, 0.18, (px, py, pz), verts=14))
            fl_parts.append(cone("aflame", 0.13, 0.0, 0.52, (px, py, pz + 0.34), verts=10))
    candelabras = join(cand_parts, "Candelabras", apply_loc=True)
    add_box_uv(candelabras, scale=0.45)
    set_mat(candelabras, brass)
    arena_flames = join(fl_parts, "ArenaFlames", apply_loc=True)
    set_mat(arena_flames, flame)

    # 8 royal crimson-and-gold pointed banners with planar UVs hanging along r=13.4
    banners = []
    for i in range(8):
        a = TAU * i / 8
        # Skip right in front of the center of the two giant clocks
        if 0.85 < a < 2.3:
            continue
        bx, by = 13.35 * math.cos(a), 13.35 * math.sin(a)
        bm = bmesh.new()
        v0 = bm.verts.new((-0.82, 0, 1.55))
        v1 = bm.verts.new((0.82, 0, 1.55))
        v2 = bm.verts.new((0.82, 0, -0.75))
        v3 = bm.verts.new((0.0, 0, -1.55))
        v4 = bm.verts.new((-0.82, 0, -0.75))
        bm.faces.new((v0, v1, v2, v3, v4))
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = ((co.x + 0.82) / 1.64, (co.z + 1.55) / 3.10)
        b = link("ban", bm)
        b.rotation_euler = (0, 0, a + math.pi / 2)
        b.location = (bx, by, 5.1)
        set_mat(b, banner_mat)
        banners.append(b)
    banners_obj = join(banners, "RoyalBanners", apply_loc=True)
    set_mat(banners_obj, banner_mat)

    export(os.path.join(OUT, "arena.glb"))
    preview(os.path.join(OUT, "_preview_arena.png"), (0, -11.5, 4.4), (0, 12.0, 3.8), 26)


if __name__ == "__main__":
    build_pieces()
    build_board()
    build_parlor()
    build_arena()
    print("ALL ASSETS DONE")
