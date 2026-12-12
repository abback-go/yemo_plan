## 시험판 「그녀의 방」(?proto=room) 규칙 시험 (core/rules_room.gd · docs/proto-room-spec.md v2 5장). tests/test_rules.gd 가 부른다:
##   godot --headless --path game --script res://tests/test_rules.gd
## 시작 배치·손패 · 움직임(태엽 병정 가로막힘·가위 뛰기·바늘 대각선) · 한 턴 한 수 · 내려놓기 칸 제한(상대 진영 금지) · 잡은 기물이 손패로(편 바뀜)
## · 휴대폰·액자 예외 · 곰인형 버팀 · 규칙 카드(대각선 금지 양쪽 · 천천히 해 → 사과 + 막아 줘 · 나만 봐 · 거기 서 있지 마) · 가위가 규칙 끊기
## · 특기·카드(알림 = 그녀 한 턴 쉼 · 노래 · 약병 · 막아 줘 · 한 걸음 더 · 리본 · 액자를 엎는다 → 두 수) · 승패·60수 비김 · 자동 판단 · 문구 글자
class_name TestRulesRoom
extends RefCounted

var t   # test_rules.gd (check)


func check(name: String, ok: bool, detail := "") -> void:
	t.check("그녀의 방: " + name, ok, detail)


static func run(tester) -> void:
	var r := TestRulesRoom.new()
	r.t = tester
	# 시험 함수마다 끝에서 true 를 돌려준다 — 도중에 스크립트 에러로 멈추면 실패로 센다
	for m in ["t_setup", "t_moves", "t_one_move", "t_drop", "t_prisoner", "t_phone_frame", "t_bear", "t_diag", "t_slow", "t_onlyme", "t_away",
			"t_cut", "t_cards", "t_flip", "t_win_draw", "t_ai", "t_text"]:
		if r.call(m) != true:
			r.check(m + " 이 끝까지 돌았다", false, "스크립트 에러로 멈춤")
	tester.room_done = true


# ───────── 도움 ─────────
## 빈 판에 기물만 놓은 상태: pieces = [[type, "c3", side], …] · 손패는 비운다
func board(pieces: Array, side := "me") -> Dictionary:
	var st := RulesRoom.new_game(7)
	st.pieces = []
	st.nid = 1
	for e in pieces:
		var c := C(str(e[1]))
		RulesRoom._add_piece(st, str(e[0]), str(e[2]), c.x, c.y)
	st.side = side
	st.hands = {"me": [], "her": []}
	st.rules = []
	st.unfairHit = []
	st.check = {"me": false, "her": false}
	st.ev = []
	return st


## "c3" → Vector2i(2, 2)
func C(s: String) -> Vector2i:
	return Vector2i("abcd".find(s.substr(0, 1)), int(s.substr(1)) - 1)


func at(st: Dictionary, s: String):
	return RulesRoom.piece_at(st, C(s))


func pid(st: Dictionary, s: String) -> String:
	var p = at(st, s)
	return str(p.id) if p != null else ""


func give(st: Dictionary, side: String, id: String) -> String:
	return RulesRoom._add_card(st, side, id)


func names(cells: Array) -> Array:
	var out: Array = cells.map(func(c): return "abcd"[c.x] + str(c.y + 1))
	out.sort()
	return out


func evs(st: Dictionary) -> Array:
	return RulesRoom.take_events(st)


func has_ev(list: Array, t0: String) -> bool:
	for e in list:
		if str(e.t) == t0:
			return true
	return false


func hand_ids(st: Dictionary, side: String) -> Array:
	var out: Array = st.hands[side].map(func(u): return str(st.cards[u]))
	out.sort()
	return out


func mv(st: Dictionary, from: String, to: String) -> Dictionary:
	return RulesRoom.apply(st, {"k": "move", "pid": pid(st, from), "to": C(to)})


# ───────── 시험 ─────────
func t_setup() -> bool:
	var st := RulesRoom.new_game(3)
	var lay := []
	for p in st.pieces:
		lay.append("%s:%s%d:%s" % [p.type, "abcd"[int(p.x)], int(p.y) + 1, p.side])
	lay.sort()
	check("시작 배치(지시서 3-1)", lay == ["bear:c1:me", "doll:c4:her", "doll:d5:her", "heart:c5:her", "me:b1:me", "needle:b5:her", "soldier:a1:me"], str(lay))
	check("내 시작 손패 = 기물 4 + 기능 3", hand_ids(st, "me") == ["c_again", "c_guard", "c_potion", "d_frame", "d_musicbox", "d_phone", "d_scissors"], str(hand_ids(st, "me")))
	check("그녀 시작 손패 = 커터칼 + 리본 2 + 규칙 4", hand_ids(st, "her") == ["d_cutter", "h_away", "h_diag", "h_onlyme", "h_ribbon", "h_ribbon", "h_slow"], str(hand_ids(st, "her")))
	check("내가 먼저 · 판 4×5", st.side == "me" and RulesRoom.W == 4 and RulesRoom.H == 5)
	var ev := evs(st)
	check("시작 대사", ev.size() > 0 and str(ev[0].t) == "line" and str(ev[0].key) == "start")
	return true


func t_moves() -> bool:
	# 태엽 병정: 직선 1~2칸, 가로막히면 멈춤(내 기물 너머로 못 감) · 상대 기물은 잡고 멈춤
	var st := board([["soldier", "a1", "me"], ["bear", "a2", "me"], ["me", "d1", "me"], ["doll", "c1", "her"], ["heart", "d5", "her"]])
	check("태엽 병정: 가로막히면 멈춤 · 2칸까지 · 잡기", names(RulesRoom.moves(st, at(st, "a1"))) == ["b1", "c1"], str(names(RulesRoom.moves(st, at(st, "a1")))))
	# 가위: L자 뛰기(사이 기물 넘음)
	st = board([["scissors", "b1", "me"], ["bear", "b2", "me"], ["bear", "a1", "me"], ["me", "d1", "me"], ["heart", "d5", "her"]])
	check("가위: L자 뛰기(가로막혀도 넘는다)", names(RulesRoom.moves(st, at(st, "b1"))) == ["a3", "c3", "d2"], str(names(RulesRoom.moves(st, at(st, "b1")))))
	# 바늘: 대각선 1~2칸, 가로막히면 멈춤
	st = board([["needle", "b4", "her"], ["doll", "c3", "her"], ["heart", "d5", "her"], ["me", "a1", "me"]], "her")
	check("바늘: 대각선 1~2칸 · 가로막히면 멈춤", names(RulesRoom.moves(st, at(st, "b4"))) == ["a3", "a5", "c5"], str(names(RulesRoom.moves(st, at(st, "b4")))))
	# 왕: 8방향 1칸
	st = board([["me", "b2", "me"], ["heart", "d5", "her"]])
	check("나: 8방향 1칸", RulesRoom.moves(st, at(st, "b2")).size() == 8)
	# 태엽: 3번 움직이면 풀림 → 감기
	st = board([["soldier", "a1", "me"], ["me", "d1", "me"], ["heart", "d5", "her"]])
	for i in 3:
		st.side = "me"
		var p = at(st, "a1") if at(st, "a1") != null else at(st, "a2")
		RulesRoom.apply(st, {"k": "move", "pid": p.id, "to": C("a2") if int(p.y) == 0 else C("a1")})
	st.side = "me"
	var sp = RulesRoom.piece(st, "p1")
	check("태엽 병정: 3번 움직이면 못 움직임", int(sp.wind) == 0 and RulesRoom.can_move(st, sp) == "wind")
	check("감기(한 수) → 다시 3번 · 턴이 넘어감", RulesRoom.apply(st, {"k": "skill", "pid": "p1"}).ok and int(sp.wind) == 3 and st.side == "her")
	return true


func t_one_move() -> bool:
	var st := RulesRoom.new_game(5)
	evs(st)
	check("한 턴 한 수: 움직이면 그녀 차례", mv(st, "a1", "a2").ok and st.side == "her" and int(st.ply) == 1)
	check("그녀 차례에는 내 기물을 못 움직임", RulesRoom.can_move(st, at(st, "b1")) == "turn")
	var r := RulesRoom.apply(st, {"k": "move", "pid": pid(st, "c4"), "to": C("c3")})
	check("그녀도 한 수 → 내 차례", r.ok and st.side == "me" and int(st.turn) == 2)
	var uid := ""
	for u in st.hands.me:
		if str(st.cards[u]) == "d_scissors":
			uid = u
	check("내려놓기도 한 수", RulesRoom.apply(st, {"k": "card", "uid": uid, "at": C("a3")}).ok and st.side == "her" and str(at(st, "a3").type) == "scissors")
	return true


func t_drop() -> bool:
	var st := board([["me", "b1", "me"], ["heart", "c5", "her"], ["doll", "a5", "her"]])
	var u := give(st, "me", "d_bear")
	var tg := RulesRoom.card_targets(st, u)
	var row5 := false
	for c in tg:
		if c.y == 4:
			row5 = true
	check("내 내려놓기: 그녀 진영(5줄) 빼고 빈칸 어디든", not row5 and tg.size() == 20 - 4 - 1 and not tg.has(C("b1")), str(tg.size()))
	st.side = "her"
	var hu := give(st, "her", "d_doll")
	var htg := RulesRoom.card_targets(st, hu)
	var row1 := false
	for c in htg:
		if c.y == 0:
			row1 = true
	check("그녀 내려놓기: 내 진영(1줄) 빼고", not row1 and htg.has(C("c4")) and not htg.has(C("c5")))
	st.side = "me"
	check("상대 진영에는 못 놓음", RulesRoom.can_play(st, u, C("b5")) == "target")
	var u2 := give(st, "me", "d_soldier")
	RulesRoom.apply(st, {"k": "card", "uid": u2, "at": C("a3")})
	check("내려놓은 태엽 병정은 태엽 3 · 내 편", int(at(st, "a3").wind) == 3 and at(st, "a3").side == "me" and not st.hands.me.has(u2))
	return true


func t_prisoner() -> bool:
	var st := board([["me", "b1", "me"], ["soldier", "b2", "me"], ["doll", "b4", "her"], ["heart", "d5", "her"]])
	evs(st)
	check("잡기", mv(st, "b2", "b4").ok)
	var ev := evs(st)
	check("잡은 그녀 인형 → 카드가 되어 내 손패로", hand_ids(st, "me") == ["d_doll"] and has_ev(ev, "prisoner"), str(hand_ids(st, "me")))
	var lines: Array = ev.filter(func(e): return str(e.t) == "line").map(func(e): return str(e.key))
	check("내가 잡으면 그녀 대사 「…아파.」", lines.has("myCapture"))
	# 내 편으로 내려놓기
	RulesRoom.apply(st, {"k": "move", "pid": pid(st, "d5"), "to": C("c5")})
	var u: String = st.hands.me[0]
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": C("c3")})
	check("잡은 인형을 내려놓으면 내 편", at(st, "c3") != null and str(at(st, "c3").type) == "doll" and at(st, "c3").side == "me")
	# 그녀가 잡으면 그녀 손패로
	st = board([["me", "a1", "me"], ["bear", "c2", "me"], ["cutter", "c4", "her"], ["heart", "d5", "her"]], "her")
	at(st, "c2").burst = true
	mv(st, "c4", "c2")
	check("그녀가 잡은 내 곰인형 → 그녀 손패(이건 내 거)", hand_ids(st, "her") == ["d_bear"] and str(at(st, "c2").type) == "cutter")
	return true


func t_phone_frame() -> bool:
	var st := board([["me", "a1", "me"], ["phone", "c2", "me"], ["cutter", "c4", "her"], ["heart", "d5", "her"]], "her")
	mv(st, "c4", "c2")
	var ev := evs(st)
	check("그녀가 휴대폰을 잡으면 가져가 버림(손패에 안 들어감)", st.hands.her.is_empty() and has_ev(ev, "gone"))
	st = board([["me", "a1", "me"], ["frame", "c2", "me"], ["cutter", "c4", "her"], ["needle", "a4", "her"], ["heart", "d5", "her"]], "her")
	check("그녀 기물은 사진 액자 칸에 못 들어감", not RulesRoom.moves(st, at(st, "c4")).has(C("c2")) and RulesRoom.moves(st, at(st, "c4")).has(C("c3")))
	check("바늘도 액자를 못 잡음(대각선)", not RulesRoom.moves(st, at(st, "a4")).has(C("c2")))
	check("액자는 못 움직임", RulesRoom.dests(st, at(st, "c2")).is_empty())
	return true


func t_bear() -> bool:
	var st := board([["me", "a1", "me"], ["bear", "c2", "me"], ["cutter", "c4", "her"], ["heart", "d5", "her"]], "her")
	evs(st)
	mv(st, "c4", "c2")
	var ev := evs(st)
	check("곰인형 처음 잡히면 버팀: 잡으러 온 기물은 제자리 · 곰인형 터짐", at(st, "c4") != null and str(at(st, "c4").type) == "cutter" and at(st, "c2").burst and has_ev(ev, "bounce"))
	check("버팀도 한 수(내 차례로)", st.side == "me")
	st.side = "her"
	mv(st, "c4", "c2")
	check("터진 뒤 다시 잡히면 포로", str(at(st, "c2").type) == "cutter" and hand_ids(st, "her") == ["d_bear"])
	return true


func t_diag() -> bool:
	var st := board([["me", "b2", "me"], ["needle", "c4", "her"], ["heart", "d5", "her"]], "her")
	var u := give(st, "her", "h_diag")
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": RulesRoom.NONE})
	check("규칙 카드: 그녀 차례에 내고 다음 내 턴부터", st.side == "me" and st.rules.size() == 1 and st.rules[0].armed)
	check("대각선 금지: 내 「나」도 대각선 못 감", names(RulesRoom.moves(st, at(st, "b2"))) == ["a2", "b1", "b3", "c2"], str(names(RulesRoom.moves(st, at(st, "b2")))))
	mv(st, "b2", "b1")
	check("대각선 금지: 그녀 바늘도 못 움직임 · 마음도 대각선 못 감", RulesRoom.moves(st, at(st, "c4")).is_empty() and names(RulesRoom.moves(st, at(st, "d5"))) == ["c5", "d4"])
	mv(st, "d5", "c5")
	mv(st, "b1", "b2")
	check("2턴 동안(내 턴·그녀 턴 둘씩) 이어짐", st.rules.size() == 1 and RulesRoom.moves(st, at(st, "c4")).is_empty())
	mv(st, "c5", "d5")
	check("2턴 뒤 풀림", st.rules.is_empty() and RulesRoom.moves(st, at(st, "b2")).size() == 8)
	return true


func t_slow() -> bool:
	var st := board([["me", "a1", "me"], ["bear", "c2", "me"], ["heart", "d5", "her"]], "her")
	var my := give(st, "me", "d_scissors")
	var u := give(st, "her", "h_slow")
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": RulesRoom.NONE})
	var ev := evs(st)
	check("「천천히 해」 대사(그대로)", ev.any(func(e): return str(e.t) == "line" and str(e.key) == "slow"))
	check("천천히 해: 내 턴에 내려놓기·카드 못 씀", RulesRoom.can_play(st, my, C("b3")) == "slow")
	check("천천히 해: 움직이기는 됨", mv(st, "c2", "c3").ok)
	ev = evs(st)
	check("불합리 카드 뒤 사과 대사", ev.any(func(e): return str(e.t) == "line" and str(e.key) == "slowSorry"))
	check("보상: 내 손패에 「막아 줘」 1장", hand_ids(st, "me") == ["c_guard", "d_scissors"], str(hand_ids(st, "me")))
	check("효과 뒤 규칙이 사라짐", st.rules.is_empty())
	return true


func t_onlyme() -> bool:
	var st := board([["me", "a1", "me"], ["soldier", "c2", "me"], ["doll", "c3", "her"], ["heart", "d5", "her"]], "her")
	var my := give(st, "me", "d_bear")
	var u := give(st, "her", "h_onlyme")
	check("「나만 봐」는 내가 다음 턴에 잡을 수 있을 때만(자동 판단)", RulesRoom.card_targets(st, u, true) == [RulesRoom.NONE])
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": RulesRoom.NONE})
	check("나만 봐: 「나」 말고는 못 움직임", RulesRoom.can_move(st, at(st, "c2")) == "onlyme" and not RulesRoom.moves(st, at(st, "a1")).is_empty())
	check("나만 봐: 내려놓기는 됨", RulesRoom.can_play(st, my, C("b3")) == "")
	RulesRoom.apply(st, {"k": "card", "uid": my, "at": C("b3")})
	var ev := evs(st)
	check("나만 봐 뒤 사과 + 막아 줘", ev.any(func(e): return str(e.t) == "line" and str(e.key) == "onlymeSorry") and hand_ids(st, "me") == ["c_guard"])
	st = board([["me", "a1", "me"], ["soldier", "c1", "me"], ["doll", "a5", "her"], ["heart", "d5", "her"]], "her")
	u = give(st, "her", "h_onlyme")
	check("잡을 게 없으면 「나만 봐」를 내지 않음(자동 판단)", RulesRoom.card_targets(st, u, true).is_empty())
	return true


func t_away() -> bool:
	var st := board([["me", "a1", "me"], ["scissors", "c3", "me"], ["heart", "d5", "her"]], "her")
	var u := give(st, "her", "h_away")
	check("거기 서 있지 마: 대상 = 내 기물(나 제외)", RulesRoom.card_targets(st, u) == [C("c3")])
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": C("c3")})
	check("다음 내 턴에 그 기물이 내 손패로 돌아옴", at(st, "c3") == null and hand_ids(st, "me") == ["d_scissors"] and st.rules.is_empty())
	return true


func t_cut() -> bool:
	var st := board([["me", "a1", "me"], ["scissors", "b2", "me"], ["doll", "c4", "her"], ["heart", "d5", "her"]], "her")
	var u1 := give(st, "her", "h_diag")
	RulesRoom.apply(st, {"k": "card", "uid": u1, "at": RulesRoom.NONE})
	check("가위로 잡기 전 규칙 1장", st.rules.size() == 1)
	mv(st, "b2", "c4")
	var ev := evs(st)
	check("가위가 그녀 기물을 잡으면 최근 규칙도 끊음", st.rules.is_empty() and has_ev(ev, "cut"))
	return true


func t_cards() -> bool:
	# 휴대폰 알림: 그녀가 다음 턴을 건너뜀(한 판 한 번)
	var st := board([["me", "a1", "me"], ["phone", "b2", "me"], ["doll", "c4", "her"], ["heart", "d5", "her"]])
	RulesRoom.apply(st, {"k": "skill", "pid": pid(st, "b2")})
	var ev := evs(st)
	check("휴대폰 알림 → 그녀가 다음 턴을 건너뜀 · 다시 내 차례", st.side == "me" and has_ev(ev, "skip") and ev.any(func(e): return str(e.t) == "line" and str(e.key) == "alarm"))
	check("알림은 한 판에 한 번", RulesRoom.can_skill(st, at(st, "b2")) == "used")
	# 오르골 노래: 다음 상대 턴 동안 주변 8칸 상대 기물 멈춤
	st = board([["me", "a1", "me"], ["musicbox", "b3", "me"], ["doll", "c4", "her"], ["needle", "d2", "her"], ["heart", "d5", "her"]])
	RulesRoom.apply(st, {"k": "skill", "pid": pid(st, "b3")})
	check("노래: 오르골 곁 인형은 못 움직임 · 먼 바늘은 움직임", RulesRoom.can_move(st, at(st, "c4")) == "frozen" and RulesRoom.can_move(st, at(st, "d2")) == "")
	mv(st, "d2", "c1")
	check("노래는 그녀 턴이 끝나면 풀림", not at(st, "b3").sing)
	# 약병: 칸과 주변 8칸의 그녀 기물 다음 그녀 턴 잠듦
	st = board([["me", "a1", "me"], ["doll", "c4", "her"], ["doll", "b5", "her"], ["heart", "d5", "her"]])
	var u := give(st, "me", "c_potion")
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": C("c4")})
	check("약병: 주변 그녀 기물 잠듦", RulesRoom.can_move(st, at(st, "c4")) == "sleep" and RulesRoom.can_move(st, at(st, "d5")) == "sleep" and RulesRoom.can_move(st, at(st, "b5")) == "sleep")
	# 막아 줘: 다음 그녀 턴 동안 안 잡힘
	st = board([["me", "a1", "me"], ["bear", "c2", "me"], ["cutter", "c4", "her"], ["heart", "d5", "her"]])
	at(st, "c2").burst = true
	u = give(st, "me", "c_guard")
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": C("c2")})
	check("막아 줘: 그녀가 그 칸에 못 들어감", not RulesRoom.moves(st, at(st, "c4")).has(C("c2")))
	mv(st, "c4", "c3")
	check("막아 줘는 그녀 턴이 끝나면 풀림", not at(st, "c2").guard)
	# 한 걸음 더: 내 기물 둘을 하나씩
	st = board([["me", "a1", "me"], ["bear", "c2", "me"], ["heart", "d5", "her"]])
	u = give(st, "me", "c_again")
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": RulesRoom.NONE})
	check("한 걸음 더: 카드를 내도 내 차례", st.side == "me" and int(st.again) == 2)
	mv(st, "c2", "c3")
	check("한 걸음 더: 같은 기물은 다시 못 움직임", st.side == "me" and RulesRoom.can_move(st, at(st, "c3")) == "acted")
	mv(st, "a1", "b1")
	check("한 걸음 더: 두 번째 기물을 움직이면 턴 끝", st.side == "her")
	# 그만: 두 번째 수 없이 끝내기
	st = board([["me", "a1", "me"], ["bear", "c2", "me"], ["heart", "d5", "her"]])
	u = give(st, "me", "c_again")
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": RulesRoom.NONE})
	mv(st, "c2", "c3")
	check("한 걸음 더: 「그만」으로 끝낼 수 있음", RulesRoom.apply(st, {"k": "stop"}).ok and st.side == "her")
	# 리본: 내 기물 하나(나 포함) 다음 내 턴 못 움직임
	st = board([["me", "a1", "me"], ["heart", "d5", "her"]], "her")
	u = give(st, "her", "h_ribbon")
	check("리본은 「나」도 묶을 수 있음", RulesRoom.card_targets(st, u).has(C("a1")))
	RulesRoom.apply(st, {"k": "card", "uid": u, "at": C("a1")})
	check("리본: 다음 내 턴 못 움직임", st.side == "me" and RulesRoom.can_move(st, at(st, "a1")) == "bound")
	return true


func t_flip() -> bool:
	var st := board([["me", "a1", "me"], ["frame", "b2", "me"], ["doll", "c4", "her"], ["heart", "d5", "her"]], "her")
	check("액자를 엎는다: 판에 액자가 있을 때", RulesRoom.can_flip(st, C("b2")) == "")
	RulesRoom.apply(st, {"k": "flip", "at": C("b2")})
	var ev := evs(st)
	check("액자 제거 + 그녀 대사(그대로)", at(st, "b2") == null and ev.any(func(e): return str(e.t) == "line" and str(e.key) == "flip"))
	mv(st, "a1", "a2")
	check("분노: 그녀가 다음 턴에 두 수", st.side == "her" and int(st.left) == 2)
	mv(st, "c4", "c3")
	check("분노: 첫 수 뒤에도 그녀 차례", st.side == "her")
	mv(st, "c3", "c2")
	check("분노: 두 수 뒤 내 차례", st.side == "me")
	check("액자를 엎는다는 한 판 한 번", RulesRoom.can_flip(st, C("b2")) != "")
	return true


func t_win_draw() -> bool:
	var st := board([["me", "a1", "me"], ["soldier", "d3", "me"], ["heart", "d5", "her"]])
	evs(st)
	mv(st, "d3", "d5")
	var ev := evs(st)
	check("마음을 잡으면 이김 + 대사", str(st.result) == "win" and ev.any(func(e): return str(e.t) == "line" and str(e.key) == "win"))
	check("왕은 손패로 오지 않음", st.hands.me.is_empty())
	st = board([["me", "a1", "me"], ["needle", "c3", "her"], ["heart", "d5", "her"]], "her")
	mv(st, "c3", "a1")
	check("「나」가 잡히면 짐", str(st.result) == "lose")
	st = board([["me", "a1", "me"], ["heart", "d5", "her"]])
	st.ply = 59
	mv(st, "a1", "a2")
	ev = evs(st)
	check("양쪽 합쳐 60수 → 비김 + 대사", str(st.result) == "draw" and ev.any(func(e): return str(e.t) == "line" and str(e.key) == "draw"))
	return true


func t_ai() -> bool:
	# 바로 마음을 잡을 수 있으면 잡는다
	var st := board([["me", "a1", "me"], ["soldier", "d3", "me"], ["heart", "d5", "her"], ["doll", "a5", "her"]])
	var a := RulesRoom.ai_choose(st)
	check("자동 판단: 마음을 잡는 수", str(a.k) == "move" and a.to == C("d5"), str(a))
	# 그녀는 사진 액자를 잡지 않는다 · 고른 수는 늘 규칙상 맞다
	st = board([["me", "a1", "me"], ["frame", "c3", "me"], ["cutter", "c4", "her"], ["heart", "d5", "her"]], "her")
	a = RulesRoom.ai_choose(st)
	check("자동 판단: 액자를 잡지 않음", not (str(a.k) == "move" and a.to == C("c3")), str(a))
	# 같은 시드면 같은 판 · 끝까지 둔다
	var g1 := RulesRoom.autoplay_game(11, 30, 300)
	var g2 := RulesRoom.autoplay_game(11, 30, 300)
	check("자동 진행: 같은 시드면 같은 판", int(g1.ply) == int(g2.ply) and str(g1.result) == str(g2.result) and str(g1.stats) == str(g2.stats))
	return true


func t_text() -> bool:
	var texts := []
	var D: Dictionary = RoomData.D
	for k in D.text:
		texts.append(str(D.text[k]))
	for k in D.reasons:
		texts.append(str(D.reasons[k]))
	for k in D.lines:
		texts.append(str(D.lines[k]))
	for k in D.cards:
		texts.append(str(D.cards[k].name))
		texts.append(str(D.cards[k].text))
	for k in D.pieces:
		texts.append(str(D.pieces[k].name))
		texts.append(str(D.pieces[k].short))
		texts.append(str(D.pieces[k].info))
	for k in D.skills:
		texts.append(str(D.skills[k].name))
	texts.append("abcd12345「」→ 규칙 그녀")
	var fonts := [load("res://assets/fonts/NotoSansKR-KS.ttf"), load("res://assets/fonts/NotoSerifKR-KS-Regular.ttf"), load("res://assets/fonts/NotoSerifKR-KS-Bold.ttf")]
	var missing := {}
	for s0 in texts:
		var s: String = s0
		for i in s.length():
			var ch := s.unicode_at(i)
			if ch < 32:
				continue
			for f in fonts:
				if not f.has_char(ch):
					missing[char(ch)] = true
	check("문구·대사의 모든 글자가 글꼴에 있다", missing.is_empty(), str(missing.keys()))
	check("그녀의 대사 17줄(지시서 4장)", D.lines.size() == 17)
	return true
