## rules_room.gd — 시험판 「그녀의 방」(?proto=room) 규칙 (docs/proto-room-spec.md v2 3장 — 십이장기 느낌). 상태 사전 st 만 바꾸는 정적 함수(화면 없음).
## 수치·기물·카드·대사는 data/room_data.gd. 화면은 scenes/room_proto.gd, 시험은 tests/test_rules_room.gd, 승률 재기는 tests/sim_room.gd.
## 판: x 0~3(a~d) · y 0~4(1~5). 내 진영 y 0, 그녀 진영 y 4. 내가 먼저, **한 턴에 한 수**(움직이기 · 내려놓기 · 기능 카드 · 특기 중 하나) — 두면 턴이 저절로 넘어간다.
##   예외: 「한 걸음 더」(내 기물 둘을 하나씩) · 그녀의 분노(「액자를 엎는다」 다음 그녀 턴 두 수) · 휴대폰 알림(그녀가 다음 턴을 건너뜀).
## 잡은 기물은 카드(d_<기물>)가 되어 잡은 쪽 손패로(편이 바뀜). 내려놓기는 상대 진영 줄만 빼고 빈칸 어디든, 새것으로(태엽 3 · 곰인형 터짐 없음).
##   예외: 왕(나·마음)을 잡으면 끝 · 그녀가 휴대폰을 잡으면 없어짐 · 그녀 기물은 내 사진 액자 칸·「막아 줘」 칸에 못 들어감. 양쪽 합쳐 60수면 비김.
## 그녀의 규칙 카드: 그녀 턴에 내고(armed = false) 다음 내 턴이 시작될 때 걸린다(armed = true).
##   diag: 그녀 턴이 끝날 때마다 left −1(내 턴·그녀 턴 둘씩, 양쪽 모두 대각선 금지) · slow·onlyme(불합리): 그 내 턴에 효과 → 턴 끝에 사과 대사 + 내 손패에 「막아 줘」 → 사라짐
##   away: 낼 때 고른 내 기물(나 제외)을 내 턴이 시작될 때 내 손패로 되돌리고 사라짐. 내 가위가 그녀 기물을 잡으면 가장 최근 규칙 하나를 끊는다.
## 난수는 지금 규칙과 같은 mulberry32(Rules.rnd)를 st.rng 로 — 자동 판단이 비슷한 수 중에서 고를 때만 쓴다 → 같은 시드면 같은 판.
## 사건(st.ev): 화면이 연출하고 비운다 — turn · skip · pass · move · bounce · capture · prisoner · gone · drop · card · skill · bind · sleep · guard · again · stop
##   · flip · rule · ruleOn · ruleEnd · away · cut · apology · gift · check · line(그녀 대사 key) · result
## 자동 판단(그녀 · --autoplay 의 내 쪽): ai_choose — 미니맥스 + 알파베타(깊이 = 반수, 자리 수 상한 안에서 한 깊이씩 늘림). 점수 evaluate(둘 차례 기준).
class_name RulesRoom
extends RefCounted

const DIRS4 := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
const DIRSD := [Vector2i(1, 1), Vector2i(1, -1), Vector2i(-1, 1), Vector2i(-1, -1)]
const DIRS8 := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 1), Vector2i(1, -1), Vector2i(-1, 1), Vector2i(-1, -1)]
const KNIGHT := [Vector2i(1, 2), Vector2i(2, 1), Vector2i(2, -1), Vector2i(1, -2), Vector2i(-1, -2), Vector2i(-2, -1), Vector2i(-2, 1), Vector2i(-1, 2)]
const NONE := Vector2i(-1, -1)
const W := 4
const H := 5
const WIN := 10000.0

static var _nodes := 0
static var _budget := 0
static var _abort := false


static func D() -> Dictionary:
	return RoomData.D


static func R() -> Dictionary:
	return RoomData.D.rules


# ───────── 상태 만들기 ─────────
static func new_game(seed = null) -> Dictionary:
	var sd: int = (randi() % 1000000000) if seed == null else (int(seed) & Rules.M32)
	var st := {"seed": sd, "rng": sd if sd != 0 else 1, "ply": 0, "turn": 0, "side": "me", "result": null, "by": "",
		"pieces": [], "nid": 1, "cards": {}, "nuid": 1, "hands": {"me": [], "her": []},
		"left": 1, "again": 0, "againUsed": [], "rules": [], "skip": {"me": false, "her": false}, "rage": false,
		"alarmUsed": false, "flipUsed": false, "singing": false, "unfairHit": [], "check": {"me": false, "her": false}, "ev": []}
	for side in ["me", "her"]:
		for e in D().start[side]:
			_add_piece(st, str(e[0]), side, int(e[1]), int(e[2]))
		for id in D().hands[side]:
			_add_card(st, side, str(id))
	_ev(st, {"t": "line", "key": "start"})
	start_turn(st)
	return st


static func _add_piece(st: Dictionary, type: String, side: String, x: int, y: int) -> Dictionary:
	var pd: Dictionary = D().pieces[type]
	var p := {"id": "p%d" % int(st.nid), "type": type, "side": side, "x": x, "y": y, "mv": str(pd.move), "king": bool(pd.get("king", false)), "val": float(pd.value),
		"wind": int(R().windMax), "burst": false, "bound": false, "sleep": false, "guard": false, "sing": false}
	st.nid = int(st.nid) + 1
	st.pieces.append(p)
	return p


static func _add_card(st: Dictionary, side: String, id: String) -> String:
	var uid := ("m" if side == "me" else "h") + str(int(st.nuid))
	st.nuid = int(st.nuid) + 1
	st.cards[uid] = id
	st.hands[side].append(uid)
	return uid


static func _ev(st: Dictionary, e: Dictionary) -> void:
	if not st.has("sim"):
		st.ev.append(e)


## 쌓인 사건을 꺼낸다(화면이 연출)
static func take_events(st: Dictionary) -> Array:
	var out: Array = st.ev
	st.ev = []
	return out


static func _no(reason: String) -> Dictionary:
	return {"ok": false, "reason": reason}


static func _ok() -> Dictionary:
	return {"ok": true, "reason": ""}


# ───────── 조회 ─────────
static func other(side: String) -> String:
	return "her" if side == "me" else "me"


static func pdef(p: Dictionary) -> Dictionary:
	return D().pieces[p.type]


static func is_king(p: Dictionary) -> bool:
	return bool(p.king)


static func cell(p: Dictionary) -> Vector2i:
	return Vector2i(int(p.x), int(p.y))


static func inside(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < W and c.y < H


static func piece(st: Dictionary, pid: String):
	for p in st.pieces:
		if p.id == pid:
			return p
	return null


static func piece_at(st: Dictionary, c: Vector2i):
	for p in st.pieces:
		if int(p.x) == c.x and int(p.y) == c.y:
			return p
	return null


## 칸 → 기물(없으면 null) 표: 한 번 만들어 여러 번 본다(자동 판단이 빠르게)
static func grid(st: Dictionary) -> Array:
	var g := []
	g.resize(W * H)
	for p in st.pieces:
		g[int(p.y) * W + int(p.x)] = p
	return g


static func king(st: Dictionary, side: String):
	for p in st.pieces:
		if p.side == side and is_king(p):
			return p
	return null


static func hand(st: Dictionary, side: String) -> Array:
	return st.hands[side]


static func card_def(st: Dictionary, uid: String) -> Dictionary:
	return D().cards[st.cards[uid]]


## 상대 진영 줄(여기에는 내려놓지 못한다)
static func enemy_row(side: String) -> int:
	return H - 1 if side == "me" else 0


static func cheb(a: Vector2i, b: Vector2i) -> int:
	return maxi(absi(a.x - b.x), absi(a.y - b.y))


static func has_rule(st: Dictionary, rid: String, armed_only := false) -> bool:
	for r in st.rules:
		if r.rule == rid and (r.armed or not armed_only):
			return true
	return false


## 지금 걸려 있는 규칙(이번 턴에 효과)
static func rule_on(st: Dictionary, rid: String) -> bool:
	return has_rule(st, rid, true)


## 오르골 노래: 노래하는 상대 오르골 주변 8칸에 있으면 못 움직임
static func frozen(st: Dictionary, p: Dictionary) -> bool:
	if not st.get("singing", false):
		return false
	for q in st.pieces:
		if q.type == "musicbox" and q.sing and q.side != p.side and cheb(cell(p), cell(q)) == 1:
			return true
	return false


static func piece_value(p: Dictionary) -> float:
	if p.type == "bear" and p.burst:
		return 1.5
	if p.type == "soldier" and int(p.wind) <= 0:
		return 3.0
	return float(p.val)


# ───────── 움직임 ─────────
## 기물 p 가 들어갈 수 있는 칸(빈칸 · 잡을 수 있는 상대 칸). nodiag: 대각선 금지 · defend: 자기 편 칸도 넣는다(지킴 계산)
## 들어갈 수 없는 칸: 자기 편 · 「막아 줘」가 걸린 상대 · (그녀 기물에게) 내 사진 액자. 직선·대각선 2칸은 가로막히면 멈춘다
static func dests(st: Dictionary, p: Dictionary, g: Array = [], nodiag := false, defend := false) -> Array:
	if g.is_empty():
		g = grid(st)
	var out := []
	_walk(g, p, nodiag, defend, out, PackedInt32Array())
	return out


## 움직임 길(종류 → [방향들, 칸 수])
static func _ways(mv: String, nodiag: bool) -> Array:
	match mv:
		"king":
			return [DIRS4 if nodiag else DIRS8, 1]
		"step4":
			return [DIRS4, 1]
		"rook2":
			return [DIRS4, 2]
		"diag2":
			return [[] if nodiag else DIRSD, 2]
		"knight":
			return [KNIGHT, 1]
	return [[], 0]


## dests · _att 공용 속: out(칸 목록)에 넣거나 mark(칸 번호 → 수)에 센다
static func _walk(g: Array, p: Dictionary, nodiag: bool, defend: bool, out, mark: PackedInt32Array) -> PackedInt32Array:
	var wy := _ways(str(p.mv), nodiag)
	var steps: int = wy[1]
	var px: int = p.x
	var py: int = p.y
	var ps: String = p.side
	var her: bool = ps == "her"
	var marking := mark.size() > 0
	for d in wy[0]:
		var x := px
		var y := py
		for k in steps:
			x += d.x
			y += d.y
			if x < 0 or y < 0 or x >= W or y >= H:
				break
			var i := y * W + x
			var q = g[i]
			var ok := true
			var stop := q != null
			if q != null:
				if q.side == ps:
					ok = defend
				elif q.guard or (her and q.type == "frame"):
					ok = false
			if ok:
				if marking:
					mark[i] += 1
				else:
					out.append(Vector2i(x, y))
			if stop:
				break
	return mark


## 이 기물을 지금 움직일 수 있는가: "" = 됨, 아니면 까닭
static func can_move(st: Dictionary, p: Dictionary) -> String:
	if st.result != null:
		return "none"
	if p.side != st.side:
		return "turn"
	if p.mv == "none":
		return "none"
	if p.bound:
		return "bound"
	if p.sleep:
		return "sleep"
	if frozen(st, p):
		return "frozen"
	if p.type == "soldier" and int(p.wind) <= 0:
		return "wind"
	if p.side == "me" and not is_king(p) and rule_on(st, "onlyme"):
		return "onlyme"
	if int(st.again) > 0 and st.againUsed.has(p.id):
		return "acted"
	return ""


## 지금 둘 수 있는 이동 칸
static func moves(st: Dictionary, p: Dictionary, g: Array = []) -> Array:
	if can_move(st, p) != "":
		return []
	return dests(st, p, g, rule_on(st, "diag"))


static func move(st: Dictionary, pid: String, to: Vector2i, trusted := false) -> Dictionary:
	var p = piece(st, pid)
	if p == null:
		return _no("none")
	if not trusted:
		var why := can_move(st, p)
		if why != "":
			return _no(why)
		if not moves(st, p).has(to):
			return _no("cell")
	if p.type == "soldier":
		p.wind = int(p.wind) - 1
	if int(st.again) > 0:
		st.again = int(st.again) - 1
		st.againUsed.append(p.id)
	var from := cell(p)
	var q = piece_at(st, to)
	if q != null and q.type == "bear" and not q.burst:
		# 곰인형: 처음 잡히면 버팀 — 잡으러 온 기물은 제자리로, 곰인형은 터짐
		q.burst = true
		_ev(st, {"t": "bounce", "pid": p.id, "from": from, "to": to, "bear": q.id})
	else:
		p.x = to.x
		p.y = to.y
		_ev(st, {"t": "move", "pid": p.id, "side": p.side, "from": from, "to": to, "cap": q.id if q != null else ""})
		if q != null:
			_capture(st, q, p)
	_done(st)
	return _ok()


## 잡기: 왕이면 끝 · 그녀가 휴대폰을 잡으면 없어짐 · 나머지는 카드가 되어 잡은 쪽 손패로
static func _capture(st: Dictionary, q: Dictionary, by: Dictionary) -> void:
	st.pieces.erase(q)
	_ev(st, {"t": "capture", "pid": q.id, "type": q.type, "side": q.side, "by": by.id, "at": cell(q)})
	if is_king(q):
		st.result = "win" if q.side == "her" else "lose"
		st.by = "king"
		_ev(st, {"t": "result", "result": st.result})
		_ev(st, {"t": "line", "key": "win" if st.result == "win" else "lose"})
		return
	if q.type == "phone" and by.side == "her":
		_ev(st, {"t": "gone", "type": q.type})
	else:
		var uid := _add_card(st, str(by.side), "d_" + str(q.type))
		_ev(st, {"t": "prisoner", "side": by.side, "uid": uid, "type": q.type, "at": cell(q)})
	_ev(st, {"t": "line", "key": "herCapture" if q.side == "me" else "myCapture"})
	if by.type == "scissors" and by.side == "me" and not st.rules.is_empty():
		var r: Dictionary = st.rules.pop_back()
		_ev(st, {"t": "cut", "rule": r.rule, "uid": r.uid, "id": r.id})


# ───────── 특기 ─────────
static func skill_of(p: Dictionary) -> String:
	return str(pdef(p).get("skill", ""))


static func can_skill(st: Dictionary, p: Dictionary) -> String:
	var sk := skill_of(p)
	if sk == "" or st.result != null:
		return "none"
	if p.side != st.side:
		return "turn"
	if int(st.again) > 0:
		return "again"
	match sk:
		"wind":
			if int(p.wind) >= int(R().windMax):
				return "none"
		"alarm":
			if st.alarmUsed:
				return "used"
		"song":
			if p.sing:
				return "none"
	return ""


static func use_skill(st: Dictionary, pid: String) -> Dictionary:
	var p = piece(st, pid)
	if p == null:
		return _no("none")
	var why := can_skill(st, p)
	if why != "":
		return _no(why)
	var sk := skill_of(p)
	match sk:
		"wind":
			p.wind = int(R().windMax)
		"song":
			p.sing = true
			st.singing = true
		"alarm":
			st.alarmUsed = true
			st.skip[other(str(p.side))] = true
	_ev(st, {"t": "skill", "pid": p.id, "skill": sk})
	var ln := str(D().skills[sk].line)
	if ln != "":
		_ev(st, {"t": "line", "key": ln})
	_done(st)
	return _ok()


# ───────── 카드 ─────────
## 지금 둘 차례(st.side)가 이 카드를 놓을 수 있는 칸(대상 없는 카드는 [NONE]).
## ai = true: 자동 판단용으로 줄인 목록(같은 효과는 한 번 · 효과 없는 곳 빼기 · 규칙 카드는 '효과가 있을 때'만 — 지시서 3-6)
static func card_targets(st: Dictionary, uid: String, ai := false, g: Array = []) -> Array:
	if g.is_empty():
		g = grid(st)
	var c := card_def(st, uid)
	var side := str(st.side)
	var opp := other(side)
	var out := []
	match str(c.target):
		"drop":
			var ban := enemy_row(side)
			for y in H:
				if y == ban:
					continue
				for x in W:
					if g[y * W + x] == null:
						out.append(Vector2i(x, y))
			if ai:
				out = _drop_cells(st, str(c.piece), out, g)
		"any":
			if not ai:
				for y in H:
					for x in W:
						out.append(Vector2i(x, y))
			else:
				# 자동 판단: 깨어 있는 상대 기물 칸을 가운데로(같은 묶음은 한 번)
				var seen := {}
				var opps := []
				for q in st.pieces:
					if q.side == opp and not q.sleep and q.mv != "none":
						opps.append(q)
				for q in opps:
					var cc := Vector2i(int(q.x), int(q.y))
					var k := ""
					for q2 in opps:
						if absi(int(q2.x) - cc.x) <= 1 and absi(int(q2.y) - cc.y) <= 1:
							k += str(q2.id)
					if not seen.has(k):
						seen[k] = true
						out.append(cc)
		"mine":
			var att := _att(st, opp, g) if ai else PackedInt32Array()
			for q in st.pieces:
				if q.side == side and not q.guard and (not ai or att[int(q.y) * W + int(q.x)] > 0):
					out.append(cell(q))
		"theirs", "theirs_nk":
			for q in st.pieces:
				if q.side != opp:
					continue
				if str(c.target) == "theirs_nk" and is_king(q):
					continue
				if str(c.kind) == "ribbon" and (q.bound or q.mv == "none"):
					continue
				out.append(cell(q))
			if ai and str(c.kind) == "rule" and not _rule_useful(st, str(c.rule), g):
				out = []
		"frame":
			for q in st.pieces:
				if q.type == "frame":
					out.append(cell(q))
		"none":
			if str(c.kind) == "again":
				var n := 0
				for q in st.pieces:
					if q.side == side and not moves(st, q, g).is_empty():
						n += 1
				if n > 0:
					out.append(NONE)
			elif not ai or _rule_useful(st, str(c.get("rule", "")), g):
				out.append(NONE)
	return out


## 자동 판단: 기물을 내려놓을 만한 칸만(상대 기물을 노리는 칸 · 내 왕 곁 · 상대 왕 2칸 안)
static func _drop_cells(st: Dictionary, type: String, cells: Array, g: Array) -> Array:
	var side := str(st.side)
	var mk = king(st, side)
	var ok = king(st, other(side))
	var out := []
	for c in cells:
		if mk != null and cheb(c, cell(mk)) == 1:
			out.append(c)
			continue
		if ok != null and cheb(c, cell(ok)) <= 2:
			out.append(c)
			continue
		var t := {"type": type, "side": side, "x": c.x, "y": c.y, "mv": str(D().pieces[type].move)}
		for d in dests(st, t, g):
			var q = g[d.y * W + d.x]
			if q != null:
				out.append(c)
				break
	return out


## 규칙 카드가 지금 효과가 있는가(같은 규칙이 걸려 있으면 또 내지 않는다)
static func _rule_useful(st: Dictionary, rid: String, g: Array) -> bool:
	if has_rule(st, rid):
		return false
	var opp := other(str(st.side))
	match rid:
		"diag":
			for q in st.pieces:
				if q.side == opp and q.mv in ["king", "diag2"] and dests(st, q, g).size() > dests(st, q, g, true).size():
					return true
			return false
		"slow":
			return not hand(st, opp).is_empty()
		"away":
			for q in st.pieces:
				if q.side == opp and not is_king(q):
					return true
			return false
		"onlyme":
			# 상대(나)가 다음 턴에 「나」 말고 다른 기물로 잡을 수 있을 때
			for q in st.pieces:
				if q.side != opp or is_king(q) or q.bound or q.sleep or frozen(st, q):
					continue
				for d in dests(st, q, g):
					var t = g[d.y * W + d.x]
					if t != null and not (t.type == "bear" and not t.burst):
						return true
			return false
	return true


static func can_play(st: Dictionary, uid: String, at: Vector2i) -> String:
	if st.result != null:
		return "none"
	if not hand(st, str(st.side)).has(uid):
		return "turn"
	if int(st.again) > 0:
		return "again"
	if st.side == "me" and rule_on(st, "slow"):
		return "slow"
	if not card_targets(st, uid).has(at):
		return "target"
	return ""


static func play_card(st: Dictionary, uid: String, at: Vector2i, trusted := false) -> Dictionary:
	var why := "" if trusted else can_play(st, uid, at)
	if why != "":
		return _no(why)
	var side := str(st.side)
	var c := card_def(st, uid)
	var id := str(st.cards[uid])
	hand(st, side).erase(uid)
	_ev(st, {"t": "card", "side": side, "uid": uid, "id": id, "at": at})
	match str(c.kind):
		"drop":
			var p := _add_piece(st, str(c.piece), side, at.x, at.y)
			_ev(st, {"t": "drop", "pid": p.id, "type": p.type, "side": side, "at": at, "uid": uid})
		"potion":
			var pids := []
			for q in st.pieces:
				if q.side != side and cheb(cell(q), at) <= 1:
					q.sleep = true
					pids.append(q.id)
			_ev(st, {"t": "sleep", "pids": pids, "at": at})
		"guard":
			var q = piece_at(st, at)
			q.guard = true
			_ev(st, {"t": "guard", "pid": q.id})
		"again":
			st.again = 2
			st.againUsed = []
			_ev(st, {"t": "again"})
		"ribbon":
			var q = piece_at(st, at)
			q.bound = true
			_ev(st, {"t": "bind", "pid": q.id})
		"rule":
			var rid := str(c.rule)
			var r := {"rule": rid, "uid": uid, "id": id, "left": int(D().ruleDefs[rid].left), "armed": false, "target": ""}
			if rid == "away":
				var tq = piece_at(st, at)
				r.target = str(tq.id) if tq != null else ""
			st.rules.append(r)
			_ev(st, {"t": "rule", "rule": rid, "uid": uid, "target": r.target})
	var ln := str(c.get("line", ""))
	if ln != "":
		_ev(st, {"t": "line", "key": ln})
	_done(st)
	return _ok()


## 그녀: 「액자를 엎는다」(손패와 별개, 한 판 한 번 · 판에 액자가 있을 때만) → 액자 제거 + 분노(다음 그녀 턴 두 수)
static func can_flip(st: Dictionary, at: Vector2i) -> String:
	if st.result != null or st.side != "her":
		return "turn"
	if st.flipUsed:
		return "used"
	var q = piece_at(st, at)
	if q == null or q.type != "frame":
		return "target"
	return ""


static func flip(st: Dictionary, at: Vector2i) -> Dictionary:
	var why := can_flip(st, at)
	if why != "":
		return _no(why)
	var q = piece_at(st, at)
	st.flipUsed = true
	st.rage = true
	st.pieces.erase(q)
	_ev(st, {"t": "card", "side": "her", "uid": "", "id": "h_flip", "at": at})
	_ev(st, {"t": "flip", "pid": q.id, "at": at})
	_ev(st, {"t": "line", "key": "flip"})
	_done(st)
	return _ok()


## 「한 걸음 더」 도중 두 번째 수를 두지 않고 끝내기
static func stop(st: Dictionary) -> Dictionary:
	if st.result != null or int(st.again) <= 0:
		return _no("none")
	st.again = 0
	_ev(st, {"t": "stop"})
	_done(st)
	return _ok()


## 행동 하나: {k: move, pid, to} · {k: card, uid, at} · {k: skill, pid} · {k: flip, at} · {k: stop} · {k: pass}
## trusted = true: 자동 판단이 actions() 로 만든 수 — 다시 따지지 않는다(빠르게)
static func apply(st: Dictionary, a: Dictionary, trusted := false) -> Dictionary:
	match str(a.k):
		"move":
			return move(st, str(a.pid), a.to, trusted)
		"card":
			return play_card(st, str(a.uid), a.at, trusted)
		"skill":
			return use_skill(st, str(a.pid))
		"flip":
			return flip(st, a.at)
		"stop":
			return stop(st)
		"pass":
			if st.result != null:
				return _no("none")
			_ev(st, {"t": "pass", "side": st.side})
			_end_turn(st)
			return _ok()
	return _no("none")


# ───────── 턴 ─────────
## 한 수를 둔 뒤: 「한 걸음 더」가 남았으면 계속 · 분노로 두 수면 한 번 더 · 아니면 턴 끝
static func _done(st: Dictionary) -> void:
	if st.result != null:
		return
	_check(st)
	if int(st.again) > 0:
		for q in st.pieces:
			if q.side == st.side and not moves(st, q).is_empty():
				return
		st.again = 0   # 더 움직일 기물이 없다
	st.left = int(st.left) - 1
	if int(st.left) > 0:
		return
	_end_turn(st)


static func _end_turn(st: Dictionary) -> void:
	var side := str(st.side)
	_cleanup(st, side)
	st.ply = int(st.ply) + 1
	if int(st.ply) >= int(R().plies):
		st.result = "draw"
		st.by = "plies"
		_ev(st, {"t": "result", "result": "draw"})
		_ev(st, {"t": "line", "key": "draw"})
		return
	st.side = other(side)
	start_turn(st)


## 턴 끝 정리: 이 턴 동안만 걸리는 상태를 푼다(묶임·잠듦 = 그 기물 편의 턴 동안 · 막음·노래 = 상대 턴 동안)
static func _cleanup(st: Dictionary, side: String) -> void:
	var sing := false
	for p in st.pieces:
		if p.side == side:
			p.bound = false
			p.sleep = false
			sing = sing or p.sing
		else:
			p.guard = false
			p.sing = false
	st.singing = sing
	st.again = 0
	st.againUsed = []
	if side == "me":
		# 불합리 카드가 효과를 낸 내 턴 끝: 그녀의 사과 대사 + 내 손패에 「막아 줘」
		for rid in st.unfairHit:
			_ev(st, {"t": "line", "key": str(D().ruleDefs[rid].apology)})
			var uid := _add_card(st, "me", "c_guard")
			_ev(st, {"t": "apology", "rule": rid, "uid": uid})
		st.unfairHit = []
		for r in st.rules.duplicate():
			if str(r.rule) in ["slow", "onlyme"] and r.armed:
				st.rules.erase(r)
				_ev(st, {"t": "ruleEnd", "rule": r.rule, "uid": r.uid})
	else:
		for r in st.rules.duplicate():
			if str(r.rule) == "diag" and r.armed:
				r.left = int(r.left) - 1
				if int(r.left) <= 0:
					st.rules.erase(r)
					_ev(st, {"t": "ruleEnd", "rule": r.rule, "uid": r.uid})


static func start_turn(st: Dictionary) -> void:
	var side := str(st.side)
	st.left = 1
	st.again = 0
	st.againUsed = []
	if side == "me":
		st.turn = int(st.turn) + 1
		for r in st.rules:
			r.armed = true
	if st.skip[side]:
		# 휴대폰 알림: 이 턴을 건너뜀(수로 세지 않는다)
		st.skip[side] = false
		_ev(st, {"t": "turn", "side": side, "turn": st.turn, "ply": st.ply})
		_ev(st, {"t": "skip", "side": side})
		_cleanup(st, side)
		st.side = other(side)
		start_turn(st)
		return
	if side == "her" and st.rage:
		st.rage = false
		st.left = 2
	_ev(st, {"t": "turn", "side": side, "turn": st.turn, "ply": st.ply, "left": st.left})
	if side == "me":
		for r in st.rules.duplicate():
			match str(r.rule):
				"slow", "onlyme":
					st.unfairHit.append(str(r.rule))
					_ev(st, {"t": "ruleOn", "rule": r.rule})
				"away":
					_apply_away(st, r)
					st.rules.erase(r)
					_ev(st, {"t": "ruleEnd", "rule": "away", "uid": r.uid})
	_check(st)


## 「거기 서 있지 마」: 고른 내 기물을 판에서 내 손패로(카드가 됨)
static func _apply_away(st: Dictionary, r: Dictionary) -> void:
	var p = piece(st, str(r.target))
	if p == null or p.side != "me":
		return
	st.pieces.erase(p)
	var uid := _add_card(st, "me", "d_" + str(p.type))
	_ev(st, {"t": "away", "pid": p.id, "type": p.type, "uid": uid, "at": cell(p)})


## 체크(왕이 노려짐) 표시가 새로 생기면 사건 — 그녀의 마음을 처음 노리면 그녀 대사. 자동 판단의 복사본에서는 따지지 않는다(빠르게)
static func _check(st: Dictionary) -> void:
	if st.result != null or st.has("sim"):
		return
	var g := grid(st)
	for side in ["me", "her"]:
		var k = king(st, side)
		var att: bool = k != null and attack_map(st, other(side), g).has(cell(k))
		if att and not st.check[side]:
			_ev(st, {"t": "check", "side": side})
			if side == "her":
				_ev(st, {"t": "line", "key": "check"})
		st.check[side] = att


# ───────── 자동 판단 ─────────
## side 가 (지금 또는 다음) 자기 차례에 움직여 들어갈 수 있는 칸 → 그 칸을 노리는 기물 수.
## 묶임·잠듦·멈춤은 그 차례까지 남아 있으므로 뺀다. 규칙(대각선 금지 · 나만 봐)도 그 차례에 걸려 있을지로
static func attack_map(st: Dictionary, side: String, g: Array = [], defend := false) -> Dictionary:
	if g.is_empty():
		g = grid(st)
	var a := _att(st, side, g, defend)
	var out := {}
	for i in a.size():
		if a[i] > 0:
			out[Vector2i(i % W, i / W)] = a[i]
	return out


## attack_map 의 빠른 속(자동 판단): 칸 번호(y·W + x) → 노리는 기물 수
static func _att(st: Dictionary, side: String, g: Array, defend := false) -> PackedInt32Array:
	var now: bool = side == st.side
	var nodiag := false
	var only_king := false
	for r in st.rules:
		match str(r.rule):
			"diag":
				if now or not r.armed:
					nodiag = true   # 지금 걸려 있음 · 다음 내 턴에 걸림
				else:
					# 다음 차례 시작까지 그녀 턴 끝이 몇 번인지(지금 내 차례 → 그녀 다음 차례는 0번, 지금 그녀 차례 → 내 다음 차례는 1번)
					var need := 1 if st.side == "me" else 2
					if int(r.left) >= need:
						nodiag = true
			"onlyme":
				if side == "me" and (r.armed if now else not r.armed):
					only_king = true
	var out := PackedInt32Array()
	out.resize(W * H)
	var sing: bool = st.singing
	for p in st.pieces:
		if p.side != side:
			continue
		if p.bound or p.sleep or (p.type == "soldier" and int(p.wind) <= 0):
			continue
		if only_king and not p.king:
			continue
		if sing and frozen(st, p):
			continue
		out = _walk(g, p, nodiag, defend, null, out)
	return out


static var _cv := {}


static func _card_value(id: String) -> float:
	if _cv.has(id):
		return _cv[id]
	var c: Dictionary = D().cards[id]
	var A: Dictionary = D().ai
	var v := float(A.cards.get(str(c.kind), 0.5))
	if str(c.kind) == "drop":
		v = float(D().pieces[c.piece].value) * float(A.hand)
	_cv[id] = v
	return v


## 둘 차례(side) 기준 점수(큰 + = side 에게 좋음)
static func evaluate(st: Dictionary, side: String) -> float:
	var A: Dictionary = D().ai
	var hang := float(A.hang)
	var appr := float(A.approach)
	var zone := float(A.zone)
	var opp := other(side)
	var g := grid(st)
	var my_att := _att(st, side, g)
	var op_att := _att(st, opp, g)
	var mk = null
	var ok = null
	for p in st.pieces:
		if p.king:
			if p.side == side:
				mk = p
			else:
				ok = p
	if mk == null:
		return -WIN
	if ok == null:
		return WIN
	var mkc := Vector2i(int(mk.x), int(mk.y))
	var okc := Vector2i(int(ok.x), int(ok.y))
	var v := 0.0
	var take := 0.0
	for p in st.pieces:
		if p.king:
			continue
		var val := piece_value(p)
		var c := Vector2i(int(p.x), int(p.y))
		var i := c.y * W + c.x
		var mobile: bool = p.mv != "none"
		if p.side == side:
			v += val
			if op_att[i] > 0 and not p.guard:
				v -= val * hang
			if mobile:
				v += (4 - cheb(c, okc)) * appr
		else:
			v -= val
			if my_att[i] > 0:
				take = maxf(take, 0.5 if (p.type == "bear" and not p.burst) else val)
			if mobile:
				v -= (4 - cheb(c, mkc)) * appr
	v += take * float(A.take)
	for uid in st.hands[side]:
		v += _card_value(st.cards[uid])
	for uid in st.hands[opp]:
		v -= _card_value(st.cards[uid])
	if my_att[okc.y * W + okc.x] > 0:
		v += float(A.kingTake)
	if op_att[mkc.y * W + mkc.x] > 0:
		v -= float(A.kingThreat)
	for d in DIRS8:
		var a: Vector2i = mkc + d
		if a.x >= 0 and a.y >= 0 and a.x < W and a.y < H and op_att[a.y * W + a.x] > 0:
			v -= zone
		var b: Vector2i = okc + d
		if b.x >= 0 and b.y >= 0 and b.x < W and b.y < H and my_att[b.y * W + b.x] > 0:
			v += zone
	return v


## 지금 차례가 둘 수 있는 수(같은 카드 id 는 한 번). ai = true 면 카드 대상을 줄이고, 잡는 수부터 늘어놓는다
static func actions(st: Dictionary, ai := false) -> Array:
	var out := []
	if st.result != null:
		return out
	var side := str(st.side)
	var g := grid(st)
	for p in st.pieces:
		if p.side != side:
			continue
		for c in moves(st, p, g):
			var q = g[c.y * W + c.x]
			var o := 0.0
			if q != null:
				o = 1000.0 if is_king(q) else 100.0 + piece_value(q) * 10.0 - piece_value(p)
			out.append({"k": "move", "pid": p.id, "to": c, "o": o})
		if can_skill(st, p) == "":
			out.append({"k": "skill", "pid": p.id, "o": 5.0})
	if int(st.again) > 0:
		out.append({"k": "stop", "o": -1.0})
	elif not (side == "me" and rule_on(st, "slow")):
		var seen := {}
		for uid in hand(st, side):
			var id := str(st.cards[uid])
			if seen.has(id):
				continue
			seen[id] = true
			for at in card_targets(st, uid, ai, g):
				out.append({"k": "card", "uid": uid, "at": at, "o": 10.0})
	if side == "her" and not st.flipUsed and int(st.again) <= 0:
		for q in st.pieces:
			if q.type == "frame":
				out.append({"k": "flip", "at": cell(q), "o": 10.0})
	if ai:
		out.sort_custom(func(x, y): return float(x.o) > float(y.o))
	return out


## 자동 판단의 복사본: 바뀌는 것만 깊게 복사한다. cards(uid → id)는 늘기만 하므로 함께 쓴다(ai_choose 가 뿌리에서 따로 떼어 둠 —
## 깊이 우선이라 같은 uid 를 다른 갈래가 덮어써도 지금 보는 갈래는 맞다). ev 는 복사본에서 쌓지 않는다(_ev)
static func _sim_copy(st: Dictionary) -> Dictionary:
	var s: Dictionary = st.duplicate(false)
	var ps := []
	ps.resize(st.pieces.size())
	for i in st.pieces.size():
		ps[i] = st.pieces[i].duplicate()
	s.pieces = ps
	s.hands = {"me": st.hands.me.duplicate(), "her": st.hands.her.duplicate()}
	var rs := []
	for r in st.rules:
		rs.append(r.duplicate())
	s.rules = rs
	s.skip = st.skip.duplicate()
	s.againUsed = st.againUsed.duplicate()
	s.unfairHit = st.unfairHit.duplicate()
	s.sim = true
	return s


## 둘 차례 기준 값(네가맥스): 자식이 같은 편 차례면(한 걸음 더 · 분노) 부호를 바꾸지 않는다
static func _child(s2: Dictionary, side: String, depth: int, alpha: float, beta: float) -> float:
	if s2.side == side:
		return _search(s2, depth, alpha, beta)
	return -_search(s2, depth, -beta, -alpha)


static func _search(s: Dictionary, depth: int, alpha: float, beta: float) -> float:
	if s.result != null:
		if str(s.result) == "draw":
			return 0.0
		var won: bool = (str(s.result) == "win") == (str(s.side) == "me")
		return (WIN + depth) if won else -(WIN + depth)
	_nodes += 1
	if _nodes > _budget:
		_abort = true
		return 0.0
	if depth <= 0:
		return evaluate(s, str(s.side))
	var side := str(s.side)
	var acts := actions(s, true)
	if acts.is_empty():
		acts = [{"k": "pass"}]
	var best := -INF
	for a in acts:
		var s2 := _sim_copy(s)
		if not apply(s2, a, true).ok:
			continue
		var v := _child(s2, side, depth - 1, alpha, beta)
		if _abort:
			return 0.0
		if v > best:
			best = v
		if v > alpha:
			alpha = v
		if alpha >= beta:
			break
	return best if best > -INF else evaluate(s, side)


## 지금 차례의 한 수(빈 사전 = 둘 수 없음 → {k: pass}). 깊이를 1부터 늘리며(자리 수 상한을 넘으면 앞 깊이의 답),
## 가장 좋은 점수와 noise 안쪽인 수들 중에서 시드 난수로 하나 — 같은 시드면 같은 판
static func ai_choose(st: Dictionary, depth := -1, budget := -1) -> Dictionary:
	var A: Dictionary = D().ai
	var max_depth: int = int(A.depth) if depth < 0 else depth
	var root := _sim_copy(st)
	root.cards = st.cards.duplicate()
	root.ev = []
	var side := str(root.side)
	var acts := actions(root, true)
	if acts.is_empty():
		return {"k": "pass"}
	# 바로 왕을 잡는 수
	for a in acts:
		if float(a.o) >= 1000.0:
			return a
	var noise := float(A.noise)
	var kids := []
	for a in acts:
		kids.append({"a": a, "v": 0.0})
	_nodes = 0
	_budget = int(A.nodes) if budget < 0 else budget
	var done := []
	for d in range(1, max_depth + 1):
		_abort = false
		var best := -INF
		var vals := []
		for kd in kids:
			# 가장 좋은 수 − noise 보다 나쁜 수는 정확한 값이 필요 없다(알파베타로 잘라도 된다)
			var s2 := _sim_copy(root)
			if not apply(s2, kd.a, true).ok:
				vals.append(-INF)
				continue
			var v := _child(s2, side, d - 1, best - noise - 0.01 if best > -INF else -INF, INF)
			if _abort:
				break
			vals.append(v)
			best = maxf(best, v)
		if _abort:
			# 자리 수 상한: 이 깊이에서 끝까지 본 수가 있으면(앞 깊이의 가장 좋은 수부터 본다) 그 수들 중에서
			if not vals.is_empty():
				var part := []
				for i in vals.size():
					part.append({"a": kids[i].a, "v": vals[i]})
				part.sort_custom(func(x, y): return float(x.v) > float(y.v))
				done = part
			break
		for i in kids.size():
			kids[i].v = vals[i]
		kids.sort_custom(func(x, y): return float(x.v) > float(y.v))
		done = kids.duplicate()
		if float(kids[0].v) >= WIN:
			break   # 이기는 길을 찾았다
	if done.is_empty():
		return kids[0].a
	var top := float(done[0].v)
	var pool := []
	for kd in done:
		if float(kd.v) >= top - noise:
			pool.append(kd.a)
	if pool.size() == 1 or top >= WIN or top <= -WIN:
		return pool[0]
	return pool[Rules.rint(st, pool.size())]


## 규칙만으로 한 판(시험·승률 재기): 양쪽 모두 ai_choose. 반환 = 끝난 상태(st.stats: 쓴 카드·특기 수)
static func autoplay_game(seed: int, max_actions := 400, budget := -1) -> Dictionary:
	var st := new_game(seed)
	var stats := {}
	var n := 0
	while st.result == null and n < max_actions:
		n += 1
		var a := ai_choose(st, -1, budget)
		if not apply(st, a).ok:
			apply(st, {"k": "pass"})
		for e in take_events(st):
			var key := ""
			match str(e.t):
				"card":
					key = str(e.id)
				"skill":
					key = "skill_" + str(e.skill)
				"prisoner", "away", "cut", "skip", "pass", "bounce":
					key = str(e.t) + "_" + str(e.get("side", ""))
			if key != "":
				stats[key] = int(stats.get(key, 0)) + 1
	st.stats = stats
	return st
