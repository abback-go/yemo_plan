## room_proto.gd — 시험판 「그녀의 방」 화면·조작·연출 (docs/proto-room-spec.md v2 2장). 주소 ?proto=room(헤드리스 --proto=room)일 때만 main.gd 가 연다.
## 3D: 지금 전투의 탁자·카메라(ui/board_table.gd — 50° 그대로)를 다시 쓰고, 그 위에 가로 4 × 세로 5 칸·기물·강조를 2D 로 그린다(탁자 평면의 점을 화면에 투영).
##   기물 = 코드로 그린 서 있는 패 + 이름(지금 주인이 나면 크림색, 그녀면 검정에 진홍 테두리), 위에 상태(태엽 · 터짐 · 잠듦 · 묶임 · 막음 · 노래 · 멈춤).
##   그녀의 손 = 탁자 그녀 쪽 왼편의 말 받침(쇼기처럼): 기물 카드는 서 있는 말로, 리본은 이름 패로 앞면 그대로 늘어놓는다(그녀가 잡은 내 기물이 보인다).
##   쓰지 않은 규칙 카드는 뒷면 패 하나에 장수만. 패에 마우스를 올리거나 탭하면 그 카드를 크게(규칙 카드 뒷면은 보여 주지 않는다).
##   걸려 있는 그녀의 규칙 카드는 탁자 오른쪽에 3D 카드로 펼치고 남은 턴을 적는다(마우스를 올리거나 탭하면 크게).
## 2D: 그녀 = 탁자 건너편 어두운 실루엣(긴 머리) + 말풍선(data/room_data.gd lines — 지시서 4장 그대로). 그녀가 카드를 내면 가운데에 크게 잠깐.
##   내 손패 = 지금 전투의 손패(ui/board_hand.gd — 왼손 위 부채꼴 · 누르면 두 손이 쥐고 올라옴)를 그대로(RoomHand: 카드 앞면만 이 판의 것). 잡은 기물은 카드가 되어 그 칸에서 손패로 날아온다.
## 조작(마우스·터치 같음): 한 턴에 한 수 — 내 기물 누르기 → 갈 수 있는 칸(금빛)·잡을 수 있는 칸(붉은빛) → 칸 누르기(= 이번 턴 끝). 특기가 있으면 기물 옆에 단추.
##   손패 카드를 끌어 칸에 놓거나, 카드를 눌러 고른 뒤 칸을 누른다. 그녀 기물을 누르면 그 기물이 노리는 칸. 「한 걸음 더」 도중에는 「그만」 단추.
## 그녀 차례: 짧게 생각하는 척(0.5~1초) 하고 RulesRoom.ai_choose 로 한 수(분노면 두 수). 자동 진행(--autoplay)은 내 쪽도 같은 판단을 화면 조작과 같은 길로. 저장하지 않는다.
## 시험 훅(?test=1): window.room.state() · geom(kind, id) · auto() → window.__roomOut (tests/web/room.js)
class_name RoomProto
extends Control

const NONE := Vector2i(-1, -1)
const W := RulesRoom.W
const H := RulesRoom.H
static var current: RoomProto = null

var st := {}
var mode := "busy"        # idle | busy | over
var table: BoardTable
var hand: RoomHand
var her_layer: Control
var board_layer: Control
var hud: Control
var top: Control
var big_ctl: Control
var zoom_ctl: Control
var stop_btn: Btn
var skill_btn: Btn
var turn_label: Label
var ply_label: Label
var hint_label: Label
var result_panel: Control
var sel_pid := ""         # 고른 내 기물
var sel_uid := ""         # 고른 손패 카드(놓을 칸을 고르는 중)
var info_pid := ""        # 누른 그녀 기물(노리는 칸 보기)
var drag := {}            # 손패에서 끄는 카드 {uid, start, moved, open}
var hl := {}              # 칸 → move | cap | target | threat
var hot := NONE           # 끄는 카드가 가리키는 칸
var disp := {}            # 기물 id → {uv: 보이는 자리(판 좌표, 칸 가운데 = x+0.5), drop: 떨어지는 중(1 → 0), over: 연출이 정한 자리}
var ghosts: Array = []    # 잡혀 사라지는 기물 {type, side, uv, a}
var last_move: Array = [] # 그녀의 마지막 이동 [from, to]
var bubble_text := ""
var bubble_left := 0.0    # 말풍선이 남은 시간(ms)
var bubble_a := 0.0
var big := {}             # 그녀가 낸 카드 크게 {id}
var zoom_id := ""         # 크게 보는 카드 id
var zoom_side := "her"
var zoom_sticky := false
var prompt := ""
var touch := false
var thinking := false
var think_ms := 0         # 그녀가 마지막으로 생각한 시간(탐색만, ms) · 가장 긴 시간 — 시험 훅
var think_max := 0
var _t := 0.0
var _hidden: Array = []   # 연출 전인 카드(손패에 아직 안 보임 — 잡은 기물 · 돌아온 기물 · 사과 카드)
var _auto_t := 0.0
var _auto_busy := false
var _js: Array = []
var _her_glow: Texture2D
var _jswin: JavaScriptObject
var log: Array = []


# ───────── 열기 ─────────
static func open(parent: Node, seed = null) -> RoomProto:
	var r := RoomProto.new()
	parent.add_child(r)
	r.start(seed)
	return r


func _exit_tree() -> void:
	if current == self:
		current = null


static func D() -> Dictionary:
	return RoomData.D


func B() -> Dictionary:
	return RoomData.D.board


func L() -> Dictionary:
	return BattleV2Data.D.layout


func T(key: String, args := {}) -> String:
	var s := str(D().text.get(key, key))
	for k in args:
		s = s.replace("{" + str(k) + "}", str(args[k]))
	return s


func note(s: String) -> void:
	log.append(s)
	if log.size() > 300:
		log.pop_front()
	G.ctl.note("room " + s)


func start(seed) -> void:
	current = self
	position = Vector2.ZERO
	size = Vector2(1920, 1080)
	mouse_filter = Control.MOUSE_FILTER_STOP
	st = RulesRoom.new_game(int(seed) if seed != null and str(seed) != "" else null)
	_build()
	_js_hooks()
	note("seed=%d" % int(st.seed))
	_sync()
	await FX.fade(0, 400)
	if not is_inside_tree():
		return
	await _play(RulesRoom.take_events(st))
	_set_idle()


# ───────── 화면 만들기 ─────────
func _build() -> void:
	table = BoardTable.new()
	table.name = "table"
	add_child(table)
	table.setup()
	add_child(UI.tex_rect(UI.grad([[0, Color(0, 0, 0, 0)], [0.62, Color(0.02, 0, 0.01, 0.25)], [1, Color(0, 0, 0, 0.75)]], "radial", 256, 256, Vector2(0.5, 0.45), 0.78), Rect2(0, 0, 1920, 1080)))
	var c := float(B().cell)
	var zn := float(B().zNear)
	for x in W:
		table.label("col%d" % x, "abcd"[x], Vector3((x - W / 2.0 + 0.5) * c, 0, zn + 0.3), 72)
	for y in H:
		table.label("row%d" % y, str(y + 1), Vector3(-W / 2.0 * c - 0.3, 0, zn - (y + 0.5) * c), 72)
	her_layer = _layer(0, _draw_her)
	board_layer = _layer(0, _draw_board)
	hud = _layer(0, _draw_hud)
	turn_label = UI.label("", 30, Color("#efe3e5"), "serif_bold", HORIZONTAL_ALIGNMENT_LEFT, 5)
	turn_label.position = Vector2(26, 12)
	add_child(turn_label)
	ply_label = UI.label("", 20, Color("#c9bcb6"), "sans_bold", HORIZONTAL_ALIGNMENT_LEFT, 3)
	ply_label.position = Vector2(28, 56)
	add_child(ply_label)
	hint_label = UI.label("", 19, Color("#c9bcb6"), "sans", HORIZONTAL_ALIGNMENT_CENTER, 3)
	hint_label.position = Vector2(600, 960)
	hint_label.size = Vector2(760, 110)
	hint_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hint_label.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	add_child(hint_label)
	hand = RoomHand.new()
	hand.board = self
	hand.name = "hand"
	add_child(hand)
	top = _layer(220, _draw_top)
	big_ctl = _layer(225, _draw_big)
	big_ctl.modulate.a = 0.0
	zoom_ctl = _layer(240, _draw_zoom)
	# 「그만」(한 걸음 더 도중)·특기 단추는 맨 뒤에 붙인다(누르기는 나무 순서 — 뒤에 붙인 것이 먼저)
	stop_btn = UI.button(T("stop"), 34, _on_stop)
	stop_btn.name = "stop"
	stop_btn.fit(Vector2(58, 18))
	stop_btn.position = Vector2(float(L().endTurn.x), float(L().endTurn.y))
	stop_btn.z_index = 46
	stop_btn.visible = false
	add_child(stop_btn)
	skill_btn = UI.button("", 26, _on_skill, "sans_bold")
	skill_btn.name = "skill"
	skill_btn.z_index = 47
	skill_btn.visible = false
	add_child(skill_btn)


func _layer(z: int, cb: Callable) -> Control:
	var c := Control.new()
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	c.size = Vector2(1920, 1080)
	c.z_index = z
	c.draw.connect(func(): cb.call(c))
	add_child(c)
	return c


# ───────── 판 자리 (탁자 평면 → 화면) ─────────
## 판 좌표(u 0~4 가로, v 0~5 세로 — 칸 (x, y) 의 가운데 = (x + 0.5, y + 0.5)) → 탁자 위 3D 점
func p3(u: float, v: float) -> Vector3:
	var c := float(B().cell)
	return Vector3((u - W / 2.0) * c, 0, float(B().zNear) - v * c)


func scr(u: float, v: float) -> Vector2:
	return table.to_screen(p3(u, v))


func cell_center(c: Vector2i) -> Vector2:
	return scr(c.x + 0.5, c.y + 0.5)


func cell_quad(c: Vector2i) -> PackedVector2Array:
	return PackedVector2Array([scr(c.x, c.y), scr(c.x + 1, c.y), scr(c.x + 1, c.y + 1), scr(c.x, c.y + 1)])


## 화면 점 아래의 바닥 칸
func ground_cell(p: Vector2) -> Vector2i:
	var g = table.ground(p)
	if g == null:
		return NONE
	var c := float(B().cell)
	var cc := Vector2i(int(floor(g.x / c + W / 2.0)), int(floor((float(B().zNear) - g.z) / c)))
	return cc if RulesRoom.inside(cc) else NONE


## 누른 칸: 서 있는 말(위로 솟은 패)을 앞줄부터 먼저, 없으면 바닥 칸
func cell_at(p: Vector2) -> Vector2i:
	var ps: Array = st.pieces.duplicate()
	ps.sort_custom(func(a, b): return int(a.y) < int(b.y))
	for q in ps:
		var g := tile_geom(_uv(q))
		if (g.rect as Rect2).grow(6.0 if touch else 0.0).has_point(p):
			return RulesRoom.cell(q)
	return ground_cell(p)


## 말이 서는 자리: base(칸 가운데 화면 점) · w(그 칸의 화면 너비) · rect(서 있는 패)
func tile_geom(uv: Vector2) -> Dictionary:
	var base := scr(uv.x, uv.y)
	var w := (scr(uv.x + 0.5, uv.y) - scr(uv.x - 0.5, uv.y)).length()
	var tw := w * 0.6
	var th := w * 0.74
	var bottom := base + Vector2(0, w * 0.16)
	return {"base": base, "w": w, "rect": Rect2(bottom.x - tw / 2.0, bottom.y - th, tw, th)}


func _uv(p: Dictionary) -> Vector2:
	var d: Dictionary = disp.get(p.id, {})
	if d.has("over"):
		return d.over
	return d.get("uv", Vector2(int(p.x) + 0.5, int(p.y) + 0.5))


func deck_center() -> Vector2:
	var Dk: Dictionary = L().deck
	return Vector2(float(Dk.x) + float(Dk.w) / 2.0, float(Dk.y) + float(Dk.h) / 2.0)


func hand_list() -> Array:
	var out: Array = st.hands.me.duplicate() if not st.is_empty() and mode != "over" else []
	for u in _hidden:
		out.erase(u)
	return out


## 손패 카드를 지금 낼 수 있는가(금빛 테두리)
func playable(uid: String) -> bool:
	if mode != "idle" or st.side != "me" or st.result != null or int(st.again) > 0 or RulesRoom.rule_on(st, "slow"):
		return false
	return not RulesRoom.card_targets(st, uid).is_empty()


# ───────── 카드 앞면 ─────────
## side: 이 카드를 가진 쪽(기물 카드의 말 색)
static func card_face(id: String, side := "me") -> Dictionary:
	var c: Dictionary = RoomData.D.cards[id]
	return {"kind": "mine", "name": str(c.name), "cost": "", "text": str(c.text), "owner": "", "room": id, "side": side}


## 카드 한 장: 지금 전투의 카드 앞면(BoardPieces.draw_face) + 기물 카드는 그림 자리에 그 기물(코드로 그린 패) · 그녀 카드는 「규칙」/「그녀」 표
static func draw_card(ci: CanvasItem, r: Rect2, f: Dictionary) -> void:
	BoardPieces.draw_face(ci, r, f)
	var id := str(f.get("room", ""))
	if id == "":
		return
	var c: Dictionary = RoomData.D.cards[id]
	if str(c.kind) == "drop":
		var w := r.size.x * 0.34
		var pr := Rect2(r.position.x + r.size.x * 0.5 - w / 2.0 + r.size.x * 0.06, r.position.y + r.size.y * 0.13, w, w * 1.25)
		draw_tile(ci, pr, str(c.piece), str(f.get("side", "me")))
	elif id.begins_with("h_"):
		var tr := Rect2(r.position.x + r.size.x * 0.36, r.position.y + r.size.y * 0.2, r.size.x * 0.5, r.size.y * 0.1)
		BoardPieces.text_in(ci, tr, "규칙" if str(c.kind) == "rule" else "그녀", int(r.size.x * 0.11), Color("#ff9aa6"), "serif_bold", HORIZONTAL_ALIGNMENT_CENTER, maxi(1, int(r.size.x * 0.012)))


## 탁자 위 3D 카드의 앞면을 이 판의 그림(draw_card)으로 바꾼다
func _room_face(c: BoardTable.Card3D) -> void:
	for con in c.fctl.draw.get_connections():
		c.fctl.draw.disconnect(con.callable)
	var ctl := c.fctl
	c.fctl.draw.connect(func(): RoomProto.draw_card(ctl, Rect2(Vector2.ZERO, ctl.size), c.face))
	c.fctl.queue_redraw()
	c.fvp.render_target_update_mode = SubViewport.UPDATE_ONCE


## 서 있는 말 하나(판 · 카드 그림 같은 모양): r = 패의 앞면 사각형
static func draw_tile(ci: CanvasItem, r: Rect2, type: String, side: String, alpha := 1.0, o := {}) -> void:
	var pd: Dictionary = RoomData.D.pieces[type]
	var mine := side == "me"
	var king := bool(pd.get("king", false))
	var face := Color("#efe3c8") if mine else Color("#171013")
	var edge := Color("#7a5532") if mine else Color("#b0182c")
	if king:
		edge = Color("#c9a04a") if mine else Color("#ff2e48")
	var ink := Color("#2b1a12") if mine else Color("#f6e2e2")
	if bool(o.get("spent", false)):
		face = face.darkened(0.38)
		ink = ink.darkened(0.25)
	face.a *= alpha
	edge.a *= alpha
	ink.a *= alpha
	var s := r.size.x / 100.0
	if bool(o.get("sel", false)) or bool(o.get("can", false)):
		var gc := Color(1, 0.86, 0.4, (0.95 if bool(o.get("sel", false)) else 0.4) * alpha)
		var gb := UI.box(Color(0, 0, 0, 0), gc, int(16 * s), maxi(2, int((6 if bool(o.get("sel", false)) else 3) * s)))
		gb.draw_center = false
		ci.draw_style_box(gb, r.grow(5 * s))
	# 두께(아래로 비치는 옆면) → 앞면
	ci.draw_style_box(UI.box(Color(edge.darkened(0.55), alpha), Color.TRANSPARENT, int(10 * s)), Rect2(r.position + Vector2(0, 7 * s), r.size))
	ci.draw_style_box(UI.box(face, edge, int(10 * s), maxi(2, int((6.5 if king else 4.0) * s))), r)
	ci.draw_rect(Rect2(r.position.x + 8 * s, r.position.y + 6 * s, r.size.x - 16 * s, 4 * s), Color(1, 1, 1, 0.22 * alpha) if mine else Color(1, 0.35, 0.42, 0.28 * alpha))
	var top_pad := 0.0
	if king:
		top_pad = r.size.y * 0.22
		var ec := r.position + Vector2(r.size.x / 2.0, r.size.y * 0.16)
		if type == "me":
			_crown(ci, ec, 16 * s, Color(Color("#c9a04a"), alpha))
		else:
			_heart(ci, ec, 15 * s, Color(Color("#e0263c"), alpha))
	var name := str(pd.short)
	var fs := BoardPieces.fit_size(name, "sans_bold", int(30 * s), r.size.x - 12 * s)
	BoardPieces.text_in(ci, Rect2(r.position.x, r.position.y + top_pad, r.size.x, r.size.y - top_pad), name, fs, ink, "sans_bold")


static func _crown(ci: CanvasItem, c: Vector2, s: float, col: Color) -> void:
	var pts := PackedVector2Array([c + Vector2(-s, s * 0.55), c + Vector2(-s, -s * 0.45), c + Vector2(-s * 0.5, s * 0.05), c + Vector2(0, -s * 0.7),
		c + Vector2(s * 0.5, s * 0.05), c + Vector2(s, -s * 0.45), c + Vector2(s, s * 0.55)])
	ci.draw_colored_polygon(pts, col)


static func _heart(ci: CanvasItem, c: Vector2, s: float, col: Color) -> void:
	var pts := PackedVector2Array()
	for i in 32:
		var t := TAU * i / 32.0
		pts.append(c + Vector2(16.0 * pow(sin(t), 3), -(13.0 * cos(t) - 5.0 * cos(2 * t) - 2.0 * cos(3 * t) - cos(4 * t))) * s / 17.0)
	ci.draw_colored_polygon(pts, col)


static func _ellipse(ci: CanvasItem, c: Vector2, rad: Vector2, col: Color, width := -1.0) -> void:
	var pts := PackedVector2Array()
	for i in 33:
		var t := TAU * i / 32.0
		pts.append(c + Vector2(cos(t) * rad.x, sin(t) * rad.y))
	if width < 0.0:
		pts.remove_at(32)
		ci.draw_colored_polygon(pts, col)
	else:
		ci.draw_polyline(pts, col, width, true)


# ───────── 그리기: 그녀(실루엣) ─────────
func _draw_her(ci: Control) -> void:
	var c := Vector2(960, 44 + sin(_t * 1.1) * 2.0)
	var dark := Color(0.025, 0.008, 0.016)
	# 뒤의 어스름한 붉은 빛(어두운 실루엣이 탁자 위에서 보이게) — 생각하는 동안 조금 밝게
	if _her_glow == null:
		_her_glow = UI.grad([[0, Color(0.62, 0.16, 0.2, 0.62)], [0.55, Color(0.34, 0.06, 0.1, 0.3)], [1, Color(0, 0, 0, 0)]], "radial", 128, 128, Vector2(0.5, 0.5), 0.5)
	var ga := 1.0 + (0.25 + 0.15 * sin(_t * 6.0) if thinking else 0.0)
	ci.draw_texture_rect(_her_glow, Rect2(c.x - 520, c.y - 260, 1040, 560), false, Color(ga, ga, ga, 1))
	ci.draw_set_transform(c, 0.0, Vector2(1.55, 1.55))
	c = Vector2.ZERO
	# 아래로 갈수록 탁자에 묻히게(점마다 알파 — 판 맨 뒷줄 위에서 사라진다)
	var fade := func(pts: PackedVector2Array, a: float) -> PackedColorArray:
		var cols := PackedColorArray()
		for p in pts:
			cols.append(Color(dark, a * clampf((134.0 - p.y * 1.55) / 70.0, 0.0, 1.0)))
		return cols
	var body := PackedVector2Array()
	for v in [Vector2(-34, 38), Vector2(34, 38), Vector2(76, 66), Vector2(160, 96), Vector2(212, 150), Vector2(226, 220), Vector2(-226, 220), Vector2(-212, 150), Vector2(-160, 96), Vector2(-76, 66)]:
		body.append(c + v)
	ci.draw_polygon(body, fade.call(body, 0.95))
	var hair := PackedVector2Array()
	var sw := sin(_t * 0.9) * 3.0
	for v in [Vector2(-60, -28), Vector2(-52, -56), Vector2(-30, -72), Vector2(0, -78), Vector2(30, -72), Vector2(52, -56), Vector2(60, -28), Vector2(66, 4), Vector2(76, 46),
			Vector2(90 + sw, 96), Vector2(108 + sw, 146), Vector2(124 + sw, 196), Vector2(70, 210), Vector2(0, 214), Vector2(-70, 210), Vector2(-124 - sw, 196), Vector2(-108 - sw, 146),
			Vector2(-90 - sw, 96), Vector2(-76, 46), Vector2(-66, 4)]:
		hair.append(c + v)
	ci.draw_polygon(hair, fade.call(hair, 0.97))
	var head := PackedVector2Array()
	for i in 32:
		var t := TAU * i / 32.0
		head.append(c + Vector2(cos(t) * 42.0, sin(t) * 50.0 + 2.0))
	ci.draw_polygon(head, fade.call(head, 1.0))
	# 머리카락 윤곽에 진홍 빛 한 줄
	var rim := hair.duplicate()
	rim.append(hair[0])
	var rc := PackedColorArray()
	for p in rim:
		rc.append(Color(0.62, 0.06, 0.13, 0.55 * clampf((134.0 - p.y * 1.55) / 70.0, 0.0, 1.0)))
	ci.draw_polyline_colors(rim, rc, 2.0, true)
	ci.draw_set_transform(Vector2.ZERO)


# ───────── 그리기: 판 · 기물 ─────────
func _draw_board(ci: Control) -> void:
	if st.is_empty() or table == null:
		return
	var pulse := 0.5 + 0.5 * sin(_t * 5.0)
	for y in H:
		for x in W:
			var q := cell_quad(Vector2i(x, y))
			var col := Color(0.05, 0.02, 0.03, 0.42) if (x + y) % 2 == 0 else Color(0.85, 0.74, 0.62, 0.12)
			if y == 0:
				col = col.blend(Color(0.95, 0.86, 0.66, 0.16))
			elif y == H - 1:
				col = col.blend(Color(0.6, 0.04, 0.1, 0.22))
			ci.draw_colored_polygon(q, col)
	if last_move.size() == 2:
		for c in last_move:
			ci.draw_colored_polygon(cell_quad(c), Color(0.75, 0.1, 0.18, 0.2))
	# 강조: 갈 수 있는 칸 · 잡을 수 있는 칸 · 카드를 놓을 칸 · 그녀 기물이 노리는 칸
	for c in hl:
		var kind := str(hl[c])
		var q := cell_quad(c)
		var fill := Color(1, 0.84, 0.36, 0.26)
		var edge := Color(1, 0.84, 0.36, 0.85)
		match kind:
			"cap":
				fill = Color(1, 0.16, 0.22, 0.34)
				edge = Color(1, 0.3, 0.36, 0.95)
			"target":
				fill = Color(1, 0.84, 0.36, 0.16 + 0.12 * pulse)
			"threat":
				fill = Color(0.9, 0.1, 0.16, 0.16)
				edge = Color(0.9, 0.2, 0.26, 0.6)
		if c == hot:
			fill.a = minf(0.6, fill.a + 0.25)
		ci.draw_colored_polygon(q, fill)
		var loop := q.duplicate()
		loop.append(q[0])
		ci.draw_polyline(loop, edge, 3.0, true)
		if kind == "move":
			_ellipse(ci, cell_center(c), Vector2(11, 7), Color(1, 0.86, 0.42, 0.9))
	# 약병: 끄는 칸과 주변 8칸
	if hot != NONE and (sel_uid != "" or not drag.is_empty()):
		var uid := sel_uid if sel_uid != "" else str(drag.get("uid", ""))
		if uid != "" and st.cards.has(uid) and str(RulesRoom.card_def(st, uid).kind) == "potion":
			for dy in [-1, 0, 1]:
				for dx in [-1, 0, 1]:
					var cc := hot + Vector2i(dx, dy)
					if RulesRoom.inside(cc):
						ci.draw_colored_polygon(cell_quad(cc), Color(0.55, 0.5, 1.0, 0.28))
	# 줄
	var lc := Color(0.86, 0.76, 0.66, 0.42)
	for i in W + 1:
		ci.draw_line(scr(i, 0), scr(i, H), lc, 2.0, true)
	for i in H + 1:
		ci.draw_line(scr(0, i), scr(W, i), lc, 2.0, true)
	var frame := PackedVector2Array([scr(0, 0), scr(W, 0), scr(W, H), scr(0, H), scr(0, 0)])
	ci.draw_polyline(frame, Color(0.55, 0.36, 0.24, 0.9), 5.0, true)
	# 진영 줄 경계(내 1줄 · 그녀 5줄)
	ci.draw_line(scr(0, 1), scr(W, 1), Color(0.95, 0.86, 0.66, 0.55), 3.0, true)
	ci.draw_line(scr(0, H - 1), scr(W, H - 1), Color(0.9, 0.2, 0.3, 0.55), 3.0, true)
	# 기물(먼 줄부터)
	var items := []
	for p in st.pieces:
		items.append({"p": p, "uv": _uv(p)})
	for g in ghosts:
		items.append({"g": g, "uv": g.uv})
	items.sort_custom(func(a, b): return a.uv.y > b.uv.y)
	for it in items:
		if it.has("g"):
			var g: Dictionary = it.g
			var gg := tile_geom(g.uv)
			var gr: Rect2 = gg.rect
			gr.position.y -= (1.0 - float(g.a)) * 30.0
			draw_tile(ci, gr, str(g.type), str(g.side), float(g.a) * 0.9)
		else:
			_draw_piece(ci, it.p, it.uv, pulse)


func _draw_piece(ci: Control, p: Dictionary, uv: Vector2, pulse: float) -> void:
	var g := tile_geom(uv)
	var w: float = g.w
	var r: Rect2 = g.rect
	var d: Dictionary = disp.get(p.id, {})
	var drop := float(d.get("drop", 0.0))
	var lift := drop * 120.0 + (10.0 if p.id == sel_pid else 0.0)
	r.position.y -= lift
	var a := 1.0 - drop * 0.6
	_ellipse(ci, g.base + Vector2(0, w * 0.13), Vector2(w * 0.34, w * 0.11) * (1.0 - drop * 0.4), Color(0, 0, 0, 0.45 * a))
	if RulesRoom.is_king(p) and bool(st.check.get(p.side, false)) and st.result == null:
		_ellipse(ci, g.base + Vector2(0, w * 0.1), Vector2(w * 0.42, w * 0.15), Color(1, 0.12, 0.2, 0.55 + 0.4 * pulse), 4.0)
	var mine: bool = p.side == "me"
	var my_turn: bool = st.side == "me" and mode == "idle" and st.result == null
	var spent: bool = mine and my_turn and int(st.again) > 0 and st.againUsed.has(p.id)
	var can: bool = mine and my_turn and not spent and (not RulesRoom.moves(st, p).is_empty() or RulesRoom.can_skill(st, p) == "")
	draw_tile(ci, r, str(p.type), str(p.side), a, {"sel": p.id == sel_pid or p.id == info_pid, "spent": spent, "can": can and sel_pid == "" and sel_uid == ""})
	# 상태(말 위에 작게)
	var pills := _pills(p)
	if RulesRoom.is_king(p) and bool(st.check.get(p.side, false)) and st.result == null:
		pills.push_front([T("check"), Color("#ff5a66")])
	if pills.is_empty():
		return
	var f := Assets.font("sans_bold")
	var fs := int(clampf(w * 0.15, 16.0, 30.0))
	var widths := []
	var total := 0.0
	for pl in pills:
		var pw: float = f.get_string_size(str(pl[0]), HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x + fs * 0.8
		widths.append(pw)
		total += pw + 4.0
	var x := r.get_center().x - total / 2.0
	var y := r.position.y - fs * 1.35 - 4.0
	for i in pills.size():
		var pr := Rect2(x, y, widths[i], fs * 1.35)
		ci.draw_style_box(UI.box(Color(0.06, 0.02, 0.03, 0.88 * a), Color(pills[i][1], 0.9 * a), int(fs * 0.5), 2), pr)
		BoardPieces.text_in(ci, pr, str(pills[i][0]), fs, Color(pills[i][1], a), "sans_bold")
		x += widths[i] + 4.0


func _pills(p: Dictionary) -> Array:
	var out := []
	if p.type == "soldier":
		out.append([T("wind", {"n": int(p.wind)}), Color("#ffd36b") if int(p.wind) > 0 else Color("#ff6b76")])
	if p.burst:
		out.append([T("burst"), Color("#ff9aa4")])
	if p.sleep:
		out.append([T("sleep"), Color("#b4c0ff")])
	if RulesRoom.frozen(st, p):
		out.append([T("frozen"), Color("#a8e4ff")])
	if p.bound:
		out.append([T("bound"), Color("#ff7aa8")])
	if p.guard:
		out.append([T("guard"), Color("#9fe6ae")])
	if p.sing:
		out.append([T("sing"), Color("#f2d488")])
	return out


# ───────── 그리기: 걸린 규칙 카드 표 ─────────
func _draw_hud(ci: Control) -> void:
	if st.is_empty():
		return
	_draw_tray(ci)
	# 걸려 있는 규칙 카드: 이름 · 남은 턴(3D 카드 위 아래쪽에)
	for i in st.rules.size():
		var r: Dictionary = st.rules[i]
		var cr := table.rect_at(_rule_pos(i))
		var nm := str(RoomData.D.cards[r.id].name)
		var tg = RulesRoom.piece(st, str(r.target)) if str(r.target) != "" else null
		if tg != null:
			nm += " → " + str(RoomData.D.pieces[tg.type].name)
		var left := T("ruleNext") if not r.armed else T("ruleLeft", {"n": int(r.left)})
		var txt := nm + "\n" + left
		var fs := BoardPieces.fit_size(txt, "sans_bold", 21, 290)
		var w := maxf(cr.size.x + 30, Assets.font("sans_bold").get_string_size(nm, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x + 24)
		var pr := Rect2(cr.get_center().x - w / 2.0, cr.get_center().y + cr.size.y * 0.06, w, fs * 2.7)
		pr.position.x = minf(pr.position.x, 1912 - pr.size.x)
		ci.draw_style_box(UI.box(Color(0.08, 0.01, 0.03, 0.9), Color("#b0182c"), 10, 2), pr)
		BoardPieces.text_in(ci, pr, txt, fs, Color("#ffd9dc"), "sans_bold")


func _rule_pos(i: int) -> Vector3:
	var zs: Array = B().ruleZ
	return Vector3(float(B().ruleX), 0.004, float(zs[mini(i, zs.size() - 1)]))


## 그녀의 손(말 받침): 판 왼편, 그녀 쪽부터 두 칸씩 — [{uid, id, rect, back}] (rect = 서 있는 패의 화면 사각형). 규칙 카드는 뒷면 패 하나(back = 장수)
func her_tray() -> Array:
	var out := []
	var backs := 0
	var i := 0
	for uid in st.hands.her:
		if str(RulesRoom.card_def(st, uid).kind) == "rule":
			backs += 1
			continue
		var uv := Vector2(-0.92 - (i % 2) * 0.92, H - 0.5 - (i / 2) * 0.95)
		out.append({"uid": uid, "id": str(st.cards[uid]), "rect": tile_geom(uv).rect, "back": 0})
		i += 1
	if backs > 0:
		out.append({"uid": "", "id": "", "rect": tile_geom(Vector2(-1.38, H + 0.42)).rect, "back": backs})
	return out


func _tray_quad() -> PackedVector2Array:
	var n := 0
	for uid in st.hands.her:
		if str(RulesRoom.card_def(st, uid).kind) != "rule":
			n += 1
	var v1 := H - 0.05 - maxi(1, int(ceil(n / 2.0))) * 0.95
	return PackedVector2Array([scr(-2.4, H + 0.05), scr(-0.4, H + 0.05), scr(-0.4, v1), scr(-2.4, v1)])


func _draw_tray(ci: Control) -> void:
	var q := _tray_quad()
	ci.draw_colored_polygon(q, Color(0.16, 0.02, 0.05, 0.45))
	var loop := q.duplicate()
	loop.append(q[0])
	ci.draw_polyline(loop, Color(0.7, 0.12, 0.2, 0.55), 2.0, true)
	var lp := (q[2] + q[3]) / 2.0
	BoardPieces.text_in(ci, Rect2(lp.x - 140, lp.y + 2, 280, 30), T("herHand"), 21, Color("#f0c2c8"), "sans_bold", HORIZONTAL_ALIGNMENT_CENTER, 4)
	for e in her_tray():
		var r: Rect2 = e.rect
		_ellipse(ci, Vector2(r.get_center().x, r.end.y - 2), Vector2(r.size.x * 0.55, r.size.x * 0.17), Color(0, 0, 0, 0.4))
		if int(e.back) > 0:
			_chip(ci, r, "?", true)
			BoardPieces.text_in(ci, Rect2(r.end.x + 4, r.position.y + r.size.y * 0.25, 200, r.size.y * 0.5), T("herRules", {"n": int(e.back)}), 20, Color("#f0c2c8"), "sans_bold", HORIZONTAL_ALIGNMENT_LEFT, 4)
			continue
		var c: Dictionary = RoomData.D.cards[e.id]
		if str(c.kind) == "drop":
			draw_tile(ci, r, str(c.piece), "her")
		else:
			_chip(ci, r, str(c.name), false)


## 기물이 아닌 카드(리본 · 규칙 뒷면)의 서 있는 이름 패
func _chip(ci: CanvasItem, r: Rect2, text: String, back: bool) -> void:
	var s := r.size.x / 100.0
	var face := Color("#3a0a14") if back else Color("#5a0f1e")
	var edge := Color("#ff2e48") if back else Color("#e8b04a")
	ci.draw_style_box(UI.box(edge.darkened(0.6), Color.TRANSPARENT, int(10 * s)), Rect2(r.position + Vector2(0, 7 * s), r.size))
	ci.draw_style_box(UI.box(face, edge, int(10 * s), maxi(2, int(4 * s))), r)
	var fs := BoardPieces.fit_size(text, "sans_bold", int((40 if back else 28) * s), r.size.x - 12 * s)
	BoardPieces.text_in(ci, r, text, fs, Color("#ffe2e6"), "sans_bold")


## 말 받침의 패: 화면 점 아래의 카드 id(뒷면은 "")
func _pick_tray(p: Vector2) -> String:
	for e in her_tray():
		if (e.rect as Rect2).grow(6.0).has_point(p) and int(e.back) == 0:
			return str(e.id)
	return ""


# ───────── 그리기: 말풍선 · 안내 · 고른 카드 ─────────
func _draw_top(ci: Control) -> void:
	if bubble_a > 0.01 and bubble_text != "":
		var f := Assets.font("sans_bold")
		var fs := BoardPieces.fit_size(bubble_text, "sans_bold", int(34 * clampf(FX.ui, 1.0, 1.35)), 820)
		var tw := f.get_string_size(bubble_text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		var r := Rect2(1048, 18, tw + 60, f.get_height(fs) + 32)
		var a := bubble_a
		var tail := PackedVector2Array([r.position + Vector2(2, r.size.y * 0.38), r.position + Vector2(2, r.size.y * 0.78), Vector2(1006, 64)])
		ci.draw_style_box(UI.box(Color(0, 0, 0, 0.4 * a), Color.TRANSPARENT, 24), Rect2(r.position + Vector2(5, 8), r.size))
		ci.draw_colored_polygon(tail, Color(0.55, 0.07, 0.13, a))
		ci.draw_style_box(UI.box(Color(0.96, 0.92, 0.89, a), Color(0.55, 0.07, 0.13, a), 24, 3), r)
		BoardPieces.text_in(ci, r, bubble_text, fs, Color(0.17, 0.07, 0.09, a), "sans_bold")
	if prompt != "":
		var f3 := Assets.font("sans_bold")
		var sz := f3.get_string_size(prompt, HORIZONTAL_ALIGNMENT_LEFT, -1, 28) + Vector2(48, 18)
		var r3 := Rect2(Vector2(960 - sz.x / 2.0, 800), sz)
		ci.draw_style_box(UI.box(Color(0.04, 0, 0.016, 0.92), UI.RED, 20, 2), r3)
		BoardPieces.text_in(ci, r3, prompt, 28, Color("#ffd9dc"), "sans_bold")
	if sel_uid != "" and hand.cards.has(sel_uid):
		var q: PackedVector2Array = hand.cards[sel_uid].corners.duplicate()
		q.append(q[0])
		ci.draw_polyline(q, Color(1, 0.86, 0.4, 0.95), 5.0, true)


## 그녀가 낸 카드: 탁자 가운데 위에 크게(잠깐)
func _draw_big(ci: Control) -> void:
	if big.is_empty():
		return
	ci.draw_rect(Rect2(0, 0, 1920, 1080), Color(0, 0, 0, 0.35))
	var r := Rect2(960 - 160, 250, 320, 480)
	ci.draw_style_box(UI.box(Color(0, 0, 0, 0.55), Color.TRANSPARENT, 20), Rect2(r.position + Vector2(8, 14), r.size))
	draw_card(ci, r, card_face(str(big.id), "her"))
	BoardPieces.text_in(ci, Rect2(r.position.x - 100, r.position.y - 50, r.size.x + 200, 44), T("herCard"), 30, Color("#ffd9dc"), "serif_bold", HORIZONTAL_ALIGNMENT_CENTER, 5)


## 크게 보기: 탁자 위 카드(규칙 · 그녀의 손)에 마우스를 올리거나(휴대폰은 탭) 그 카드를
func _draw_zoom(ci: Control) -> void:
	if zoom_id == "":
		return
	var w := 300.0 * clampf(FX.ui, 1.0, 1.5)
	var r := Rect2(1480 - w, 140, w, w * 1.5)
	ci.draw_style_box(UI.box(Color(0, 0, 0, 0.55), Color.TRANSPARENT, 18), Rect2(r.position + Vector2(6, 12), r.size))
	draw_card(ci, r, card_face(zoom_id, zoom_side))


# ───────── 상태 → 화면 ─────────
func _sync() -> void:
	if st.is_empty():
		return
	var alive := {}
	for p in st.pieces:
		alive[p.id] = true
		if not disp.has(p.id):
			disp[p.id] = {"uv": Vector2(int(p.x) + 0.5, int(p.y) + 0.5), "drop": 0.0}
	for k in disp.keys():
		if not alive.has(k):
			disp.erase(k)
	_sync_rules()
	_sync_hud()


func _sync_rules() -> void:
	var want := {}
	for i in st.rules.size():
		var r: Dictionary = st.rules[i]
		var key := "rule:" + str(r.uid)
		want[key] = true
		var pos := _rule_pos(i)
		var c: BoardTable.Card3D = table.card(key)
		if c == null:
			c = table.make_card(key, card_face(str(r.id), "her"), pos)
			_room_face(c)
			c.drop_in()
		c.tpos = pos
		c.set_prio(10 + i)
	for k in table.cards.keys():
		if str(k).begins_with("rule:") and not want.has(k):
			table.push_out(k)


func _sync_hud() -> void:
	if st.is_empty():
		return
	turn_label.text = T("turnMe", {"n": int(st.turn)}) if st.side == "me" else T("turnHer")
	ply_label.text = T("plies", {"n": int(st.ply)})
	if sel_pid == "" and info_pid == "" and sel_uid == "":
		hint_label.text = T("hintTouch") if FX.touch else T("hint")
	stop_btn.visible = st.result == null and st.side == "me" and int(st.again) > 0
	stop_btn.disabled = mode != "idle"
	stop_btn.queue_redraw()
	if int(st.again) > 0 and st.side == "me" and mode == "idle" and sel_pid == "":
		prompt = T("againPick", {"n": int(st.again)})
	_place_skill_btn()
	hand.update_classes(st, mode != "idle")


func _set_idle() -> void:
	if not is_inside_tree() or st.result != null:
		return
	mode = "idle" if st.side == "me" else "busy"
	_sync()
	hand.layout()


func _clear_sel() -> void:
	sel_pid = ""
	sel_uid = ""
	info_pid = ""
	hl = {}
	hot = NONE
	prompt = ""
	skill_btn.visible = false


func _place_skill_btn() -> void:
	var p = RulesRoom.piece(st, sel_pid) if sel_pid != "" else null
	if p == null or mode != "idle" or RulesRoom.can_skill(st, p) != "":
		skill_btn.visible = false
		return
	var sk := RulesRoom.skill_of(p)
	skill_btn.set_text(T("skill", {"name": str(D().skills[sk].name)}))
	skill_btn.fit(Vector2(26, 14))
	var g := tile_geom(_uv(p))
	var r: Rect2 = g.rect
	var pos := Vector2(r.end.x + 14, r.position.y + r.size.y * 0.2)
	if pos.x + skill_btn.size.x > 1900:
		pos.x = r.position.x - 14 - skill_btn.size.x
	skill_btn.position = pos
	skill_btn.visible = true


# ───────── 고르기 ─────────
func _select_piece(p: Dictionary) -> void:
	_clear_sel()
	var pd := RulesRoom.pdef(p)
	if p.side == "me":
		sel_pid = p.id
		for c in RulesRoom.moves(st, p):
			hl[c] = "cap" if RulesRoom.piece_at(st, c) != null else "move"
		var why := RulesRoom.can_move(st, p)
		if hl.is_empty() and why != "" and RulesRoom.can_skill(st, p) != "":
			FX.toast(str(D().reasons.get(why, D().reasons.none)))
	else:
		info_pid = p.id
		for c in RulesRoom.dests(st, p, [], RulesRoom.rule_on(st, "diag")):
			hl[c] = "threat"
	hint_label.text = str(pd.name) + " — " + str(pd.info)
	_sync_hud()


func _select_card(uid: String) -> void:
	_clear_sel()
	var why := _card_block()
	if why != "":
		FX.toast(str(D().reasons.get(why, D().reasons.none)))
		_sync_hud()
		return
	var c := RulesRoom.card_def(st, uid)
	var tg := RulesRoom.card_targets(st, uid)
	if tg.is_empty():
		FX.toast(str(D().reasons.target))
		_sync_hud()
		return
	if tg == [NONE]:
		# 대상 없는 카드(한 걸음 더): 누르면 바로
		_play_card(uid, NONE)
		return
	sel_uid = uid
	if str(c.kind) != "potion":
		for t in tg:
			hl[t] = "target"
	prompt = T("pickPiece" if str(c.target) in ["mine", "theirs", "theirs_nk"] else "pickCell", {"name": str(c.name)})
	hint_label.text = str(c.name) + " — " + str(c.text).replace("\n", " ")
	_sync_hud()


## 지금 손패 카드를 쓸 수 없는 까닭("" = 됨)
func _card_block() -> String:
	if int(st.again) > 0:
		return "again"
	if RulesRoom.rule_on(st, "slow"):
		return "slow"
	return ""


## 끄는 카드가 놓일 칸들(강조)
func _drag_targets(uid: String) -> void:
	hl = {}
	if _card_block() != "":
		return
	if str(RulesRoom.card_def(st, uid).kind) != "potion":
		for t in RulesRoom.card_targets(st, uid):
			if t != NONE:
				hl[t] = "target"


# ───────── 입력 ─────────
func _gui_input(e: InputEvent) -> void:
	if not e is InputEventMouse or st.is_empty():
		return
	var is_touch: bool = e.device == InputEvent.DEVICE_ID_EMULATION
	if is_touch:
		FX.touch = true
	if e is InputEventMouseButton:
		if e.button_index == MOUSE_BUTTON_RIGHT and e.pressed:
			_cancel()
			accept_event()
			return
		if e.button_index != MOUSE_BUTTON_LEFT:
			return
		accept_event()
		if e.pressed:
			touch = is_touch
			_down(e.position)
		else:
			_up(e.position)
	elif e is InputEventMouseMotion:
		_move(e.position, is_touch)


func _thresh() -> float:
	return (12.0 if touch else 8.0) / minf(1.0, maxf(0.05, FX.css_scale))


func _cancel() -> void:
	if not drag.is_empty():
		hand.drag_uid = ""
		hand.drag_mode = ""
		drag = {}
	_clear_sel()
	hand.set_open(false)
	_sync_hud()


## 탁자 위 카드(걸린 규칙 · 그녀의 손 패) 고르기 → 카드 id("" = 없음)
func _pick_table_card(p: Vector2) -> String:
	var key := table.pick(p, func(k): return str(k).begins_with("rule:"))
	if key != "":
		var c: BoardTable.Card3D = table.card(key)
		return str(c.face.get("room", "")) if c != null else ""
	return _pick_tray(p)


func _down(p: Vector2) -> void:
	if mode == "over":
		return
	if zoom_sticky:
		zoom_sticky = false
		zoom_id = ""
		zoom_ctl.queue_redraw()
	# 손패
	var uid := hand.hit_test(p)
	if hand.open:
		if uid != "":
			drag = {"uid": uid, "start": p, "moved": false, "open": true}
			hand.lifted_uid = uid
			return
		hand.set_open(false)
		return
	if uid != "":
		if touch:
			hand.set_open(true)   # 휴대폰: 닫힌 손패는 카드가 겹쳐 있다 → 먼저 펼친다
			return
		drag = {"uid": uid, "start": p, "moved": false, "open": false}
		return
	if mode != "idle" or st.side != "me":
		var key0 := _pick_table_card(p)
		if key0 != "":
			_zoom_card(key0)
			zoom_sticky = touch
		return
	var c := cell_at(p)
	if sel_uid != "":
		if c != NONE and RulesRoom.can_play(st, sel_uid, c) == "":
			_play_card(sel_uid, c)
		else:
			if c != NONE:
				FX.toast(str(D().reasons.target))
			_clear_sel()
			_sync_hud()
		return
	if c == NONE:
		# 탁자 위 카드(크게 보기)
		var key := _pick_table_card(p)
		if key != "":
			_zoom_card(key)
			zoom_sticky = touch
		_clear_sel()
		_sync_hud()
		return
	if sel_pid != "" and hl.has(c) and str(hl[c]) in ["move", "cap"]:
		_do({"k": "move", "pid": sel_pid, "to": c})
		return
	var q = RulesRoom.piece_at(st, c)
	if q == null or (q.id == sel_pid) or (q.id == info_pid):
		_clear_sel()
		_sync_hud()
		return
	_select_piece(q)


func _move(p: Vector2, is_touch: bool) -> void:
	if not drag.is_empty():
		if not drag.moved and absf(p.x - drag.start.x) + absf(p.y - drag.start.y) > _thresh():
			if mode != "idle" or st.side != "me":
				drag = {}
				hand.lifted_uid = ""
				return
			drag.moved = true
			hand.lifted_uid = ""
			hand.drag_k = hand.open_scale() if bool(drag.open) else 0.0
			hand.set_open(false)
			hand.drag_uid = drag.uid
			hand.drag_mode = "follow"
			_clear_sel()
			_drag_targets(str(drag.uid))
		if drag.moved:
			hand.drag_pos = p
			hand.layout()
			hot = ground_cell(p)
		return
	if is_touch or touch:
		return
	# PC: 손패 위에 마우스를 올리면 펼치고, 펼친 곳 밖으로 나가면 닫는다 · 탁자 위 카드에 올리면 크게
	var hu := hand.hit_test(p)
	if hand.open and not hand.open_area().has_point(p):
		hand.set_open(false)
		hu = hand.hit_test(p)
	if hu != "" and not hand.open and mode == "idle" and sel_uid == "":
		hand.set_open(true)
	hand.set_hover(hu if hand.open else "")
	var key := _pick_table_card(p) if not hand.open else ""
	if key != "":
		_zoom_card(key)
	elif zoom_id != "":
		zoom_id = ""
		zoom_ctl.queue_redraw()
	if sel_uid != "":
		hot = ground_cell(p)


func _up(p: Vector2) -> void:
	if drag.is_empty():
		return
	var d := drag
	drag = {}
	hand.lifted_uid = ""
	if not d.moved:
		# 카드를 눌렀다(끌지 않음): 고르고 칸을 누르게
		if mode == "idle" and st.side == "me":
			hand.set_open(false)
			_select_card(str(d.uid))
		return
	hand.drag_uid = ""
	hand.drag_mode = ""
	hot = NONE
	var c := ground_cell(p)
	var tg := RulesRoom.card_targets(st, str(d.uid))
	if tg == [NONE] and _card_block() == "":
		# 대상 없는 카드: 판 위 아무 데나 놓으면
		if c != NONE:
			_play_card(str(d.uid), NONE)
			return
	var why := RulesRoom.can_play(st, str(d.uid), c) if c != NONE else "target"
	if why != "":
		hl = {}
		if c != NONE:
			FX.toast(str(D().reasons.get(why, D().reasons.none)))
		hand.layout()
		return
	_play_card(str(d.uid), c)


func _zoom_card(id: String) -> void:
	if id != zoom_id:
		zoom_id = id
		zoom_side = "her"
		zoom_ctl.queue_redraw()


func _on_skill() -> void:
	if mode != "idle" or sel_pid == "":
		return
	_do({"k": "skill", "pid": sel_pid})


func _on_stop() -> void:
	if mode != "idle" or st.side != "me" or int(st.again) <= 0:
		return
	_do({"k": "stop"})


# ───────── 행동 ─────────
## 내 한 수(화면 조작 · 자동 진행 같은 길). 두고 나서 턴이 넘어가면 그녀 차례까지
func _do(a: Dictionary) -> bool:
	_clear_sel()
	mode = "busy"
	_sync_hud()
	var r := RulesRoom.apply(st, a)
	note("me %s %s" % [str(a.k), str(r.reason) if not r.ok else _act_text(a)])
	if not r.ok:
		FX.toast(str(D().reasons.get(r.reason, D().reasons.none)))
		mode = "idle"
		_sync()
		return false
	last_move = []
	hand.set_open(false)
	await _play(RulesRoom.take_events(st))
	if not is_inside_tree():
		return true
	if st.result != null:
		_show_result()
		return true
	if st.side == "her":
		await _her_turn()
		return true
	_set_idle()
	return true


func _play_card(uid: String, at: Vector2i) -> bool:
	if RulesRoom.can_play(st, uid, at) != "":
		return false
	_fly_card(uid, cell_center(at) if at != NONE else Vector2(960, 420))
	return await _do({"k": "card", "uid": uid, "at": at})


## 낸 카드가 손패에서 그 칸으로 작아지며 날아가 사라짐
func _fly_card(uid: String, to: Vector2) -> void:
	var c: CardView = hand.detach(uid)
	if c == null:
		return
	c.z_index = 130
	c.smooth = false
	var q0: PackedVector2Array = c.corners.duplicate()
	var ctr := c.center()
	var a := FX.anim(280, [{"k": 0.0}, {"k": 1.0}], func(v):
		if is_instance_valid(c):
			var q := PackedVector2Array()
			for pt in q0:
				q.append((pt - ctr) * (1.0 - 0.8 * v.k) + ctr.lerp(to, v.k))
			c.set_quad(q, true)
			c.alpha = 1.0 - 0.85 * v.k, {"node": c, "easing": "ease-in"})
	a.finished.connect(func(): if is_instance_valid(c): c.queue_free())


func _act_text(a: Dictionary) -> String:
	match str(a.k):
		"move":
			var to: Vector2i = a.to
			return "%s→%s%d" % [str(a.pid), "abcd"[to.x], to.y + 1]
		"card":
			var at: Vector2i = a.at
			return "%s@%s" % [str(st.cards.get(a.uid, a.uid)), ("%s%d" % ["abcd"[at.x], at.y + 1]) if at != NONE else "-"]
		"skill":
			return str(a.pid)
		"flip":
			return "frame"
	return ""


## 그녀의 차례: 짧게 생각하는 척(0.5~1초) → RulesRoom.ai_choose 한 수(분노면 두 수) — 카드는 크게 보여 주고 말풍선
func _her_turn() -> void:
	while is_inside_tree() and st.result == null and st.side == "her":
		_sync()
		thinking = true
		var t0 := Time.get_ticks_msec()
		await FX.wait(260)
		if not is_inside_tree():
			return
		var t1 := Time.get_ticks_msec()
		var a := RulesRoom.ai_choose(st)
		think_ms = Time.get_ticks_msec() - t1
		think_max = maxi(think_max, think_ms)
		var spent := Time.get_ticks_msec() - t0
		note("her think %d ms nodes=%d" % [spent, RulesRoom._nodes])
		var rest := 700 - spent
		if rest > 0:
			await FX.wait(rest)
		thinking = false
		if not is_inside_tree():
			return
		var before := {}
		if str(a.k) == "move":
			var p = RulesRoom.piece(st, str(a.pid))
			if p != null:
				before = {"from": RulesRoom.cell(p)}
		var r := RulesRoom.apply(st, a)
		note("her %s %s" % [str(a.k), str(r.reason) if not r.ok else _act_text(a)])
		if not r.ok:
			RulesRoom.apply(st, {"k": "pass"})
		elif before.has("from"):
			last_move = [before.from, a.to]
		await _play(RulesRoom.take_events(st))
		await FX.wait(200)
	thinking = false
	if not is_inside_tree():
		return
	if st.result != null:
		_show_result()
		return
	_set_idle()
	# 둘 수가 하나도 없으면 넘김
	if mode == "idle" and RulesRoom.actions(st).is_empty():
		await _do({"k": "pass"})


# ───────── 연출 ─────────
func _say(key: String) -> void:
	var s := str(D().lines.get(key, ""))
	if s == "":
		return
	bubble_text = s
	bubble_left = 3200.0
	note("line %s" % key)


func _play(events: Array) -> void:
	# 손패로 들어오는 카드는 그 사건 차례에 나타나게
	for e in events:
		if str(e.t) in ["prisoner", "away", "apology"] and str(e.get("side", "me")) == "me" and e.has("uid"):
			_hidden.append(str(e.uid))
	for e in events:
		if not is_inside_tree():
			return
		var her_turn := str(st.side) == "her"
		match str(e.t):
			"line":
				_say(str(e.key))
				if her_turn or str(e.key) in ["start", "slowSorry", "onlymeSorry"]:
					await FX.wait(900)
			"turn":
				_sync()
				if str(e.side) == "me":
					FX.banner(T("turnMe", {"n": int(e.turn)}), 700)
				else:
					FX.banner(T("turnHer"), 700)
					if int(e.get("left", 1)) > 1:
						FX.toast(T("anger"), 1800)
				await FX.wait(450)
			"skip":
				FX.toast(T("skip"), 1800)
				await FX.wait(700)
			"pass":
				FX.toast(T("pass"), 1400)
			"card":
				if str(e.side) == "her":
					await _show_big(str(e.id))
			"move":
				_sync()
				await FX.wait(240)
			"bounce":
				await _bounce(e)
			"capture":
				_ghost(str(e.pid), str(e.type), str(e.side))
				var cc := cell_center(e.at)
				FX.burst(cc.x, cc.y - 40, {"count": 16, "colors": ["#ff4b5a", "#ffd9dc"] if str(e.side) == "her" else ["#efe3c8", "#b0182c"]})
				_sync()
			"prisoner":
				var nm := str(D().pieces[str(e.type)].name)
				if str(e.side) == "me":
					_card_to_hand(str(e.uid), cell_center(e.at))
					FX.toast(T("prisoner", {"name": nm}), 1500)
				else:
					FX.toast(T("herPrisoner", {"name": nm}), 1500)
				await FX.wait(260)
			"gone":
				FX.toast(T("gone"), 1600)
			"away":
				_ghost(str(e.pid), str(e.type), "me")
				_sync()
				_card_to_hand(str(e.uid), cell_center(e.at))
				FX.toast(T("awayFx", {"name": str(D().pieces[str(e.type)].name)}), 1600)
				await FX.wait(400)
			"drop":
				_sync()
				var d: Dictionary = disp.get(str(e.pid), {})
				d.drop = 1.0
				await FX.wait(260)
			"skill":
				_float_piece(str(e.pid), str(D().skills[str(e.skill)].name))
				_sync()
				await FX.wait(200)
			"bind":
				_float_piece(str(e.pid), T("bound"))
			"sleep":
				for pid in e.pids:
					_float_piece(str(pid), T("sleep"))
			"guard":
				_float_piece(str(e.pid), T("guard"))
			"again":
				FX.toast(T("againFx"), 1200)
			"flip":
				_ghost(str(e.pid), "frame", "me")
				_sync()
				await FX.wait(300)
			"rule":
				_sync_rules()
				await FX.wait(300)
			"ruleOn":
				FX.toast(T("on_" + str(e.rule)), 2200)
			"ruleEnd":
				_sync_rules()
			"cut":
				FX.toast(T("cut", {"name": str(RoomData.D.cards[str(e.id)].name)}), 2000)
				_sync_rules()
				await FX.wait(300)
			"apology":
				_card_to_hand(str(e.uid), Vector2(960, 140))
				FX.toast(T("apology"), 1800)
				await FX.wait(300)
			"check":
				if str(e.side) == "me":
					FX.toast(T("checkMe"), 1600)
		_sync_hud()
	_hidden = []
	_sync()
	hand.layout()


## 손패로 들어오는 카드: from(화면 점 — 잡은 칸 등)에서 날아와 부채꼴 자리로
func _card_to_hand(uid: String, from: Vector2) -> void:
	_hidden.erase(uid)
	if not st.hands.me.has(uid):
		return
	hand.create(st, uid, from)
	hand.layout()


func _show_big(id: String) -> void:
	big = {"id": id}
	big_ctl.queue_redraw()
	var a := FX.anim(1300, [{"a": 0.0}, {"a": 1.0, "o": 0.12}, {"a": 1.0, "o": 0.82}, {"a": 0.0}], func(v):
		if is_instance_valid(big_ctl):
			big_ctl.modulate.a = v.a, {"node": big_ctl})
	await FX.until(a)
	big = {}
	if is_instance_valid(big_ctl):
		big_ctl.modulate.a = 0.0
		big_ctl.queue_redraw()


## 곰인형 버팀: 잡으러 온 기물이 곰인형 칸까지 갔다가 제자리로
func _bounce(e: Dictionary) -> void:
	var pid := str(e.pid)
	var f: Vector2i = e.from
	var t: Vector2i = e.to
	var a0 := Vector2(f.x + 0.5, f.y + 0.5)
	var a1 := Vector2(t.x + 0.5, t.y + 0.5)
	if not disp.has(pid):
		return
	var a := FX.anim(520, [{"k": 0.0}, {"k": 0.75, "o": 0.45}, {"k": 0.0}], func(v):
		if disp.has(pid):
			disp[pid].over = a0.lerp(a1, v.k), {"node": self})
	await FX.until(a)
	if disp.has(pid):
		disp[pid].erase("over")
	var cc := cell_center(t)
	FX.float_text(cc.x, cc.y - 80, T("burst"), "small")


func _ghost(pid: String, type: String, side: String) -> void:
	if not disp.has(pid):
		return
	ghosts.append({"pid": pid, "type": type, "side": side, "uv": disp[pid].uv, "a": 1.0})


func _float_piece(pid: String, text: String) -> void:
	var p = RulesRoom.piece(st, pid)
	if p == null:
		return
	var g := tile_geom(_uv(p))
	FX.float_text((g.rect as Rect2).get_center().x, (g.rect as Rect2).position.y - 20, text, "small")


# ───────── 결과 판 ─────────
func _show_result() -> void:
	if mode == "over":
		return
	mode = "over"
	_clear_sel()
	hand.set_open(false)
	stop_btn.visible = false
	for u in hand.cards.keys():
		var c: CardView = hand.detach(u)
		if c != null:
			c.queue_free()
	_sync()
	var res := str(st.result)
	# 헤드리스 시험(CI)은 「] result」 줄로 끝까지 갔는지 본다
	G.ctl.note("result room %s ply=%d by=%s pieces=%d/%d" % [res, int(st.ply), str(st.by), st.pieces.filter(func(p): return p.side == "me").size(), st.pieces.filter(func(p): return p.side == "her").size()])
	await FX.wait(900)
	if not is_inside_tree():
		return
	result_panel = Control.new()
	result_panel.name = "result"
	result_panel.size = size
	result_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	result_panel.z_index = 300
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.6)
	dim.size = size
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	result_panel.add_child(dim)
	var box := Rect2(960 - 490, 230, 980, 470)
	var VB: Dictionary = GameData.D.vnBox
	if Assets.ok(str(VB.img)):
		var fr := NinePatchRect.new()
		fr.texture = Assets.tex(str(VB.img))
		var mg: Array = VB.margin
		fr.patch_margin_left = int(mg[0])
		fr.patch_margin_top = int(mg[1])
		fr.patch_margin_right = int(mg[2])
		fr.patch_margin_bottom = int(mg[3])
		fr.position = box.position
		fr.size = box.size
		fr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		result_panel.add_child(fr)
	else:
		var pb := UI.panel(UI.box(Color("#e9dccb"), Color("#78141e"), 18, 3))
		pb.position = box.position
		pb.size = box.size
		result_panel.add_child(pb)
	var ink := Color("#2b1a12")
	var crimson := Color("#78141e")
	var t := UI.label(T(res), 92, ink if res == "win" else crimson, "serif_wide", HORIZONTAL_ALIGNMENT_CENTER)
	t.position = Vector2(box.position.x, box.position.y + 40)
	t.size = Vector2(box.size.x, 120)
	result_panel.add_child(t)
	var sub := UI.label(T(res + "Sub", {"n": int(st.ply)}), 30, ink, "serif", HORIZONTAL_ALIGNMENT_CENTER)
	sub.position = Vector2(box.position.x, box.position.y + 168)
	sub.size = Vector2(box.size.x, 44)
	result_panel.add_child(sub)
	var ln := UI.label("「" + str(D().lines.get(res, "")) + "」", 34, crimson, "serif_bold", HORIZONTAL_ALIGNMENT_CENTER)
	ln.position = Vector2(box.position.x + 40, box.position.y + 250)
	ln.size = Vector2(box.size.x - 80, 120)
	ln.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ln.name = "lastLine"
	result_panel.add_child(ln)
	var again := UI.button(T("again"), 34, restart)
	again.name = "again"
	again.fit(Vector2(60, 16))
	again.position = Vector2(960 - again.size.x / 2.0, box.end.y + 22)
	result_panel.add_child(again)
	add_child(result_panel)
	result_panel.modulate.a = 0.0
	FX.anim(400, [{"a": 0.0}, {"a": 1.0}], func(v): if is_instance_valid(result_panel): result_panel.modulate.a = v.a, {"node": result_panel})
	if G.params.has("quit-on-end"):
		get_tree().create_timer(1.0, false).timeout.connect(func(): get_tree().quit(0))


## 「다시 하기」: 같은 시드로 처음부터(같은 판)
func restart() -> void:
	var p := get_parent()
	var sd = st.seed
	note("restart seed=%d" % int(sd))
	mode = "busy"
	await FX.fade(1, 300)
	if current == self:
		current = null
	queue_free()
	RoomProto.open(p, sd)


# ───────── 매 프레임 · 자동 진행 (--autoplay) ─────────
func _process(delta: float) -> void:
	_t += delta
	var k := 1.0 - exp(-delta * FX.speed * 11.0)
	for p in st.get("pieces", []):
		var d: Dictionary = disp.get(p.id, {})
		if d.is_empty():
			continue
		var want := Vector2(int(p.x) + 0.5, int(p.y) + 0.5)
		d.uv = d.uv.lerp(want, k) if d.uv.distance_to(want) > 0.002 else want
		if float(d.get("drop", 0.0)) > 0.0:
			d.drop = maxf(0.0, float(d.drop) - delta * FX.speed * 3.2)
	for g in ghosts:
		g.a = float(g.a) - delta * FX.speed * 2.2
	ghosts = ghosts.filter(func(g): return float(g.a) > 0.0)
	if bubble_left > 0.0:
		bubble_left -= delta * 1000.0 * maxf(1.0, FX.speed)
		bubble_a = move_toward(bubble_a, 1.0, delta * FX.speed * 6.0)
	else:
		bubble_a = move_toward(bubble_a, 0.0, delta * FX.speed * 3.0)
	her_layer.queue_redraw()
	board_layer.queue_redraw()
	hud.queue_redraw()
	top.queue_redraw()
	if skill_btn.visible:
		_place_skill_btn()
	stop_btn.z_index = 90 if hand.open else 46
	if not G.params.has("autoplay") or _auto_busy or mode != "idle" or st.side != "me" or st.result != null:
		return
	_auto_t += delta * FX.speed
	if _auto_t < 0.35:
		return
	_auto_t = 0.0
	_auto_busy = true
	await _auto_step()
	_auto_busy = false


## 자동 진행 한 수: 그녀와 같은 판단(RulesRoom.ai_choose)을 화면 조작과 같은 길로
func _auto_step() -> void:
	var a := RulesRoom.ai_choose(st)
	var ok := false
	if str(a.k) == "card":
		ok = await _play_card(str(a.uid), a.at)
	else:
		ok = await _do(a)
	if not ok:
		await _do({"k": "pass"})


# ───────── 시험 훅 (?test=1 — tests/web/room.js) ─────────
func _js_hooks() -> void:
	if not OS.has_feature("web") or not G.test:
		return
	_jswin = JavaScriptBridge.get_interface("window")
	var obj: JavaScriptObject = JavaScriptBridge.create_object("Object")
	for name in ["state", "geom", "auto"]:
		var cb: JavaScriptObject = JavaScriptBridge.create_callback(_js_call.bind(name))
		_js.append(cb)
		obj.set(name, cb)
	_jswin.room = obj


func _js_call(args: Array, name: String) -> void:
	var r = null
	if current != self or st.is_empty():
		r = {"ok": false}
	else:
		match name:
			"state":
				r = test_state()
			"geom":
				r = test_geom(str(args[0]) if args.size() > 0 else "", str(args[1]) if args.size() > 1 else "")
			"auto":
				G.params["autoplay"] = ""
				r = {"ok": true}
	if _jswin:
		_jswin.__roomOut = JSON.stringify(r)


func test_state() -> Dictionary:
	var ps := []
	for p in st.pieces:
		ps.append({"id": p.id, "type": p.type, "side": p.side, "x": int(p.x), "y": int(p.y)})
	var hd := []
	for u in st.hands.me:
		var c := RulesRoom.card_def(st, u)
		var tg := RulesRoom.card_targets(st, u) if st.side == "me" else []
		hd.append({"uid": u, "id": str(st.cards[u]), "kind": str(c.kind), "targets": tg.map(func(v): return [v.x, v.y])})
	return {"ok": true, "mode": mode, "side": st.side, "turn": int(st.turn), "ply": int(st.ply), "result": st.result, "pieces": ps, "hand": hd,
		"herHand": st.hands.her.map(func(u): return str(st.cards[u])), "open": hand.open, "sel": sel_pid, "selCard": sel_uid,
		"hl": hl.keys().map(func(v): return [v.x, v.y]), "rules": st.rules.map(func(r): return str(r.rule)), "again": int(st.again),
		"bubble": bubble_text if bubble_a > 0.01 else "", "hands": hand.max_hands, "big": str(big.get("id", "")), "handCards": hand.cards.size(),
		"think": think_ms, "thinkMax": think_max, "resultPanel": result_panel != null}


func test_geom(kind: String, id: String) -> Dictionary:
	match kind:
		"cell":
			var xy := id.split(",")
			var c := cell_center(Vector2i(int(xy[0]), int(xy[1])))
			return {"x": c.x, "y": c.y}
		"piece":
			var p = RulesRoom.piece(st, id)
			if p != null:
				var r: Rect2 = tile_geom(_uv(p)).rect
				return {"x": r.get_center().x, "y": r.get_center().y}
		"card":
			if hand.cards.has(id):
				# 펼친 손패는 카드가 겹친다 → 이 카드가 맨 위로 잡히는 점(가운데부터 왼쪽으로)
				var c2: CardView = hand.cards[id]
				var q: PackedVector2Array = c2.corners
				for u in [0.5, 0.4, 0.3, 0.22, 0.15, 0.08]:
					for v in [0.5, 0.35, 0.65]:
						var pt: Vector2 = q[0].lerp(q[1], u).lerp(q[3].lerp(q[2], u), v)
						if hand.hit_test(pt) == id:
							return {"x": pt.x, "y": pt.y}
				return {"x": c2.center().x, "y": c2.center().y}
		"stop":
			var e := Rect2(stop_btn.position, stop_btn.size)
			return {"x": e.get_center().x, "y": e.get_center().y, "visible": stop_btn.visible}
		"skill":
			var s := Rect2(skill_btn.position, skill_btn.size)
			return {"x": s.get_center().x, "y": s.get_center().y, "visible": skill_btn.visible}
		"again":
			if result_panel != null and result_panel.has_node("again"):
				var b: Control = result_panel.get_node("again")
				var ra := Rect2(b.position, b.size)
				return {"x": ra.get_center().x, "y": ra.get_center().y}
	return {"x": -1, "y": -1}


# ───────── 손패 (지금 전투의 손패 그대로 — 카드 앞면만 이 판의 것) ─────────
class RoomHand extends BoardHand:
	func create(st: Dictionary, uid: String, from = null) -> CardView:
		if cards.has(uid) and is_instance_valid(cards[uid]):
			cards[uid].queue_free()
		var c := RoomCard.new()
		c.spec = RoomProto.card_face(str(st.cards[uid]), "me")
		add_child(c)
		c.setup_face(st, uid)
		c.z_index = 50
		var p: Vector2 = from if from is Vector2 else (board.deck_center() if board != null else Vector2(460, 960))
		c.set_rect(p - Vector2(CardView.W, CardView.H) * 0.15, 0.3, true)
		c.alpha = 0.0
		FX.anim(250, [{"a": 0.0}, {"a": 1.0}], func(v): if is_instance_valid(c): c.alpha = v.a, {"node": c})
		cards[uid] = c
		return c

	func update_classes(_st: Dictionary, busy: bool) -> void:
		for uid in cards:
			cards[uid].glow = 1.0 if (not busy and board != null and board.playable(uid)) else 0.0


class RoomCard extends BoardHand.Card:
	func build(_st: Dictionary) -> void:
		for c in face.get_children():
			c.queue_free()
		var f: Dictionary = spec
		var dc := Control.new()
		dc.mouse_filter = Control.MOUSE_FILTER_IGNORE
		dc.size = face.size
		dc.draw.connect(func(): RoomProto.draw_card(dc, Rect2(Vector2.ZERO, dc.size), f))
		face.add_child(dc)
		vp.render_target_update_mode = SubViewport.UPDATE_ONCE
