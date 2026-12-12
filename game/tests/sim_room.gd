## 시험판 「그녀의 방」(?proto=room) 승률 재기 — 규칙만으로 양쪽 자동 판단(RulesRoom.ai_choose — 같은 탐색·같은 깊이)을 여러 시드로 돌려
## 내 승률·비김·평균 수·쓴 카드를 찍는다.
##   godot --headless --path game --script res://tests/sim_room.gd -- --seeds=1-30 [--trace]
## 목표(지시서 3-6): 시드 1~30 에서 내 승률 50~75% · 비김 적게 [임시]
extends SceneTree


func _init() -> void:
	var seeds := range(1, 31)
	var trace := false
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--seeds="):
			var p := a.substr(8).split("-")
			seeds = range(int(p[0]), int(p[1]) + 1) if p.size() > 1 else [int(p[0])]
		elif a == "--trace":
			trace = true
	var by := {}
	var plies := 0
	var used := {}
	var worst := 0
	var t0 := Time.get_ticks_msec()
	for sd in seeds:
		var t1 := Time.get_ticks_msec()
		var st := RulesRoom.autoplay_game(sd)
		var key := str(st.result)
		by[key] = int(by.get(key, 0)) + 1
		plies += int(st.ply)
		for k in st.stats:
			used[k] = int(used.get(k, 0)) + int(st.stats[k])
		var ms := Time.get_ticks_msec() - t1
		worst = maxi(worst, ms)
		if trace:
			print("  seed %d: %s ply=%d %s (%d ms, 수당 %.0f ms)" % [sd, key, int(st.ply), str(st.stats), ms, float(ms) / maxf(1.0, float(st.ply))])
	var n := seeds.size()
	print("sim_room 시드 %d개: 내 승률 %d/%d = %.0f%% · 짐 %d · 비김 %d · 평균 %.1f수 · %.1f초" % [n, int(by.get("win", 0)), n, 100.0 * int(by.get("win", 0)) / n,
		int(by.get("lose", 0)), int(by.get("draw", 0)), float(plies) / n, (Time.get_ticks_msec() - t0) / 1000.0])
	print("  쓴 것(합): %s" % str(used))
	quit(0)
