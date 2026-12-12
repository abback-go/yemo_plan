## room_data.gd — 시험판 「그녀의 방」(?proto=room) 수치·기물·카드·대사·문구 (docs/proto-room-spec.md v2 — 십이장기 느낌). 모두 [임시].
## 규칙은 core/rules_room.gd, 화면은 scenes/room_proto.gd. 판 좌표: x 0~3 = a~d, y 0~4 = 1~5(내 진영 1줄 = y 0, 그녀 진영 5줄 = y 4).
## 대사(lines)는 지시서 4장 표 그대로 — 고치지 않는다(사용자가 고칠 것).
class_name RoomData
extends Object

const D := {
	"rules": {
		"w": 4, "h": 5,
		"plies": 60,          # 양쪽 합쳐 이만큼 두어도 안 끝나면 비김
		"windMax": 3,         # 태엽 병정: 3번 움직이면 태엽이 풀림
	},
	# 기물(누가 가지든 움직임·특기는 같다): move = king(8방향 1) · rook2(상하좌우 직선 1~2) · knight(L자 뛰기) · step4(상하좌우 1) · diag2(대각선 1~2) · none
	# value: 자동 판단(AI)이 쓰는 가치(왕은 따로) · short: 판 위 말에 쓰는 짧은 이름(줄바꿈 \n) · origin: 처음 주인(색은 지금 주인 기준)
	"pieces": {
		"me": {"name": "나", "short": "나", "origin": "me", "move": "king", "value": 0.0, "king": true, "info": "8방향 1칸 · 잡히면 짐"},
		"heart": {"name": "마음", "short": "마음", "origin": "her", "move": "king", "value": 0.0, "king": true, "info": "8방향 1칸 · 잡으면 이김"},
		"soldier": {"name": "태엽 병정", "short": "태엽\n병정", "origin": "me", "move": "rook2", "value": 4.0, "skill": "wind",
			"info": "상하좌우 직선 1~2칸 · 3번 움직이면 태엽이 풀림 → 감기(한 수)"},
		"scissors": {"name": "가위", "short": "가위", "origin": "me", "move": "knight", "value": 4.0, "info": "L자로 뛰기 · 그녀 기물을 잡으면 그녀의 최근 규칙도 끊음"},
		"bear": {"name": "곰인형", "short": "곰\n인형", "origin": "me", "move": "step4", "value": 2.5, "info": "상하좌우 1칸 · 처음 잡히면 버팀(터짐)"},
		"musicbox": {"name": "오르골", "short": "오르골", "origin": "me", "move": "step4", "value": 2.5, "skill": "song",
			"info": "상하좌우 1칸 · 노래(한 수): 다음 상대 턴, 주변 8칸 상대 기물 못 움직임"},
		"frame": {"name": "내 사진 액자", "short": "사진\n액자", "origin": "me", "move": "none", "value": 1.0, "info": "못 움직임 · 그녀는 이 칸에 들어오지 않는다"},
		"phone": {"name": "그녀의 휴대폰", "short": "휴대폰", "origin": "her", "move": "step4", "value": 2.0, "skill": "alarm",
			"info": "상하좌우 1칸 · 알림(한 수, 한 판 한 번): 그녀가 다음 턴을 건너뜀"},
		"doll": {"name": "그녀의 인형", "short": "인형", "origin": "her", "move": "step4", "value": 2.0, "info": "상하좌우 1칸"},
		"needle": {"name": "바늘", "short": "바늘", "origin": "her", "move": "diag2", "value": 3.0, "info": "대각선 1~2칸"},
		"cutter": {"name": "커터칼", "short": "커터칼", "origin": "her", "move": "rook2", "value": 4.0, "info": "상하좌우 직선 1~2칸"},
	},
	"skills": {
		"wind": {"name": "감기", "line": ""},
		"song": {"name": "노래", "line": "song"},
		"alarm": {"name": "알림", "line": "alarm"},
	},
	# 카드: kind = drop(기물 내려놓기 — 잡은 기물도 이 카드가 된다) · potion · guard · again · ribbon · rule · flip
	# target: drop(상대 진영 빼고 빈칸) · any(아무 칸) · mine(내 기물) · theirs(상대 기물) · theirs_nk(상대 기물, 왕 제외) · frame · none
	"cards": {
		"d_soldier": {"name": "태엽 병정", "kind": "drop", "piece": "soldier", "target": "drop", "text": "내려놓기 · 직선 1~2칸\n3번 움직이면 감기"},
		"d_scissors": {"name": "가위", "kind": "drop", "piece": "scissors", "target": "drop", "text": "내려놓기 · L자 뛰기\n잡으면 규칙도 끊음"},
		"d_bear": {"name": "곰인형", "kind": "drop", "piece": "bear", "target": "drop", "text": "내려놓기 · 상하좌우 1칸\n처음 잡히면 버팀"},
		"d_musicbox": {"name": "오르골", "kind": "drop", "piece": "musicbox", "target": "drop", "text": "내려놓기 · 상하좌우 1칸\n노래: 주변 상대 기물 멈춤"},
		"d_frame": {"name": "내 사진 액자", "kind": "drop", "piece": "frame", "target": "drop", "text": "내려놓기 · 못 움직임\n그녀가 못 들어옴"},
		"d_phone": {"name": "그녀의 휴대폰", "kind": "drop", "piece": "phone", "target": "drop", "text": "내려놓기 · 상하좌우 1칸\n알림: 그녀 한 턴 쉼(한 번)"},
		"d_doll": {"name": "그녀의 인형", "kind": "drop", "piece": "doll", "target": "drop", "text": "내려놓기\n상하좌우 1칸"},
		"d_needle": {"name": "바늘", "kind": "drop", "piece": "needle", "target": "drop", "text": "내려놓기\n대각선 1~2칸"},
		"d_cutter": {"name": "커터칼", "kind": "drop", "piece": "cutter", "target": "drop", "text": "내려놓기\n직선 1~2칸"},
		"c_potion": {"name": "약병", "kind": "potion", "target": "any", "text": "고른 칸과 주변 8칸의 그녀 기물\n다음 그녀 턴 잠듦"},
		"c_guard": {"name": "막아 줘", "kind": "guard", "target": "mine", "text": "내 기물 하나가\n다음 그녀 턴 동안 안 잡힘"},
		"c_again": {"name": "한 걸음 더", "kind": "again", "target": "none", "text": "내 기물 둘을 하나씩 움직인다\n(이번 턴만 두 수)"},
		"h_ribbon": {"name": "리본", "kind": "ribbon", "target": "theirs", "text": "내 기물 하나(나 포함)를 묶음\n다음 내 턴 못 움직임", "line": "ribbon"},
		"h_diag": {"name": "비스듬한 거 싫어", "kind": "rule", "rule": "diag", "target": "none", "text": "규칙 · 2턴 동안 양쪽 모두\n대각선 이동 금지", "line": "diag"},
		"h_slow": {"name": "천천히 해", "kind": "rule", "rule": "slow", "target": "none", "unfair": true, "text": "규칙 (불합리) · 다음 내 턴\n내려놓기·카드 못 씀", "line": "slow"},
		"h_away": {"name": "거기 서 있지 마", "kind": "rule", "rule": "away", "target": "theirs_nk", "text": "규칙 · 내 기물 하나(나 제외)를\n내 손패로 되돌림", "line": "away"},
		"h_onlyme": {"name": "나만 봐", "kind": "rule", "rule": "onlyme", "target": "none", "unfair": true, "text": "규칙 (불합리) · 다음 내 턴\n「나」만 움직일 수 있음", "line": "onlyme"},
		"h_flip": {"name": "액자를 엎는다", "kind": "flip", "target": "frame", "text": "판에 액자가 있을 때 한 판 한 번\n액자 제거 → 분노: 다음 턴 두 수", "line": "flip"},
	},
	# 규칙 카드: left = 걸린 뒤 남은 그녀 턴 끝 수(diag 은 그녀 턴이 끝날 때마다 1 — 내 턴·그녀 턴 둘씩) · 나머지는 다음 내 턴에 효과를 내고 사라짐
	"ruleDefs": {
		"diag": {"left": 2},
		"slow": {"left": 1, "apology": "slowSorry"},
		"away": {"left": 1},
		"onlyme": {"left": 1, "apology": "onlymeSorry"},
	},
	# 시작 손패(카드 id 차례대로)
	"hands": {
		"me": ["d_scissors", "d_musicbox", "d_frame", "d_phone", "c_potion", "c_guard", "c_again"],
		"her": ["d_cutter", "h_ribbon", "h_ribbon", "h_diag", "h_slow", "h_away", "h_onlyme"],
	},
	# 시작 배치 [type, x, y]
	"start": {
		"me": [["soldier", 0, 0], ["me", 1, 0], ["bear", 2, 0]],
		"her": [["needle", 1, 4], ["heart", 2, 4], ["doll", 3, 4], ["doll", 2, 3]],
	},
	# 그녀의 대사 (지시서 4장 — 그대로)
	"lines": {
		"start": "한 판만 더 하자. 응?",
		"diag": "오늘은 비스듬한 거 싫어. 똑바로 와.",
		"slow": "너 너무 빨라. 조금만 천천히 해 줘.",
		"slowSorry": "…미안. 이건 좀 심했지. 한 장 더 가져가.",
		"away": "거기 말고. 내가 잘 보이는 데 있어.",
		"onlyme": "다른 거 보지 마. 나만 봐.",
		"onlymeSorry": "미워서 그런 거 아니야. 하나 더 줄게.",
		"flip": "그 사진 왜 거기 둬? 나 놀리는 거야?",
		"ribbon": "가만히 있어. 금방이야.",
		"herCapture": "이건 내 거.",
		"myCapture": "…아파.",
		"check": "왜 자꾸 가까이 와? …좋아서 그래?",
		"alarm": "(휴대폰을 본다) …누구야. 누구한테서 왔어?",
		"song": "이 노래… 어디서 났어?",
		"win": "……또 하자. 내일도. 그다음 날도.",
		"lose": "괜찮아. 어디 안 가도 돼. 여기 있으면 돼.",
		"draw": "끝나지 않네. …그럼 계속 같이 있으면 되겠다.",
	},
	# 자동 판단(AI) [임시·판단] — 미니맥스 + 알파베타(한 수 = 한 반수). 양쪽(그녀 · --autoplay 의 내 쪽) 같은 탐색·같은 깊이
	"ai": {
		"depth": 4,                # 반수(내 수·그녀 수 하나씩이 2)
		"nodes": 3000,             # 한 수에 살펴볼 자리 수 상한(웹에서 1초 안 — 넘으면 그 깊이에서 끝까지 본 수들 중에서)
		"noise": 0.3,              # 가장 좋은 수와 이만큼 안쪽인 수 중에서 시드 난수로 고른다(같은 시드 = 같은 판, 시드마다 다른 판)
		"kingTake": 60.0,          # 둘 차례에 상대 왕을 잡을 수 있음
		"kingThreat": 1.5,         # 상대가 내 왕을 노림(둘 차례라 피할 수 있다)
		"take": 0.7,               # 둘 차례에 잡을 수 있는 가장 비싼 기물 × 가치
		"hang": 0.25,              # 상대가 노리는 내 기물 × 가치
		"zone": 0.3,               # 왕 주변 칸을 노림(칸마다)
		"approach": 0.15,          # 움직이는 기물이 상대 왕에게 가까울수록(4 − 거리)
		"hand": 1.0,               # 손패의 기물 카드 = 판 위 가치 × 이만큼
		"cards": {"potion": 1.5, "guard": 1.0, "again": 1.5, "ribbon": 1.0, "rule": 0.4},
	},
	# 판 자리(탁자 단위 — ui/board_table.gd 카메라는 그대로): 가로 x = (u − 2)·cell, 세로 z = zNear − v·cell(내 1줄이 화면 아래)
	# 걸린 규칙 카드 = 탁자 오른쪽(ruleX · ruleZ). 그녀의 손(말 받침)은 판 왼편 — scenes/room_proto.gd her_tray()
	"board": {"cell": 1.016, "zNear": 3.18, "ruleX": 3.6, "ruleZ": [-1.75, -0.2, 1.35, 2.9]},
	"text": {
		"turnMe": "내 차례 · {n}수째",
		"turnHer": "그녀의 차례",
		"hint": "한 턴에 한 수 — 내 기물을 눌러 움직이기 · 손패 카드를 끌어(또는 눌러) 칸에 놓기 · 특기는 기물을 누르면 옆에 단추",
		"hintTouch": "한 턴에 한 수 — 내 기물을 탭해 움직이기 · 손패를 탭해 펼치고 카드를 끌거나 탭 → 칸 탭",
		"herHand": "그녀의 손",
		"herRules": "규칙 카드 {n}장",
		"plies": "{n} / 60수",
		"pickCell": "「{name}」 — 놓을 칸을 누르세요",
		"pickPiece": "「{name}」 — 고를 기물을 누르세요",
		"againPick": "한 걸음 더 — 움직일 내 기물을 누르세요 ({n}번 남음)",
		"stop": "그만",
		"check": "체크",
		"ruleNext": "다음 내 턴",
		"ruleLeft": "남은 {n}턴",
		"herCard": "그녀의 카드",
		"win": "이겼다",
		"lose": "졌다",
		"draw": "비겼다",
		"winSub": "{n}수 — 그녀의 「마음」을 잡았다",
		"loseSub": "{n}수 — 「나」가 잡혔다",
		"drawSub": "{n}수 — 끝나지 않았다",
		"again": "다시 하기",
		"skill": "{name} · 한 수",
		"wind": "태엽 {n}",
		"burst": "터짐",
		"sleep": "잠듦",
		"bound": "묶임",
		"guard": "막음",
		"sing": "노래",
		"frozen": "멈춤",
		"apology": "그녀의 사과 — 「막아 줘」 한 장",
		"againFx": "한 걸음 더",
		"anger": "그녀의 분노 — 이번 턴 두 수",
		"skip": "휴대폰 알림 — 그녀가 이번 턴을 건너뛴다",
		"pass": "둘 수가 없어 넘김",
		"prisoner": "「{name}」 — 내 손패로",
		"herPrisoner": "그녀가 「{name}」를 가져갔다",
		"gone": "그녀가 휴대폰을 가져가 버렸다",
		"awayFx": "「{name}」 — 손패로 돌아옴",
		"on_slow": "「천천히 해」 — 이번 턴은 움직이기·특기만",
		"on_onlyme": "「나만 봐」 — 이번 턴은 「나」만 움직일 수 있다",
		"cut": "가위가 「{name}」를 끊었다",
		"checkMe": "「나」가 노려지고 있다",
	},
	"reasons": {
		"turn": "지금은 그녀의 차례예요",
		"bound": "리본에 묶여 이번 턴은 못 움직여요",
		"sleep": "잠들어 못 움직여요",
		"frozen": "노래에 멈춰 못 움직여요",
		"wind": "태엽이 풀렸어요 — 감기(한 수)",
		"onlyme": "「나만 봐」 — 이번 턴은 「나」만 움직일 수 있어요",
		"slow": "「천천히 해」 — 이번 턴은 내려놓기·카드를 못 써요",
		"again": "한 걸음 더 — 기물을 하나 더 움직이거나 「그만」",
		"acted": "이 기물은 방금 움직였어요 — 다른 기물을",
		"used": "한 판에 한 번만 쓸 수 있어요",
		"cell": "거기로는 갈 수 없어요",
		"target": "거기에는 놓을 수 없어요",
		"none": "할 수 없어요",
	},
}
