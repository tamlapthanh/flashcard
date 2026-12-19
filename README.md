# flashmobile-client

Phone-first flashcards (Vue 3 + Vuetify, installable PWA) that study the words of LCT. Data comes from
`flashmobile-server`; this repo holds no dictionary data.

Screens: login -> deck screen (tap a dictionary to study it at once; the tag button of a dictionary opens its tags; the status filter is on top) -> study (front, then tap for the meaning,
tap again to turn the card over to the details: Sino-Viet, pitch, kanji blocks with stroke-order player, notes,
related words; the Details also show how often the word was tested and how often it was wrong; Again / Learned / Skip;
swipe or arrows to change word; speech) -> "Deck finished"; Tests (`/tests`: tests in
progress, tests assigned by an admin, finished tests split into assigned and self-made; an admin also gets `/tests/new`, the results screens, with
by test / by person / matrix views, and `/tests/access` (which decks each person may use)); settings
(card text sizes and colours, show reading / meaning / Hán Việt, four themes — Light, Dark (Midnight Teal), Soft Mint, Ocean Blue — language; a normal user may pick a voice among the ones the admin allows). The admin's app-wide voice (ElevenLabs, Google or the phone's own) is the **Default voice** card on the Users screen.

Deck screen (`DeckView.vue`): a tap anywhere on a dictionary's card studies it at once, with the status filter on top (New + Learning by default) and
the tags remembered for THAT dictionary. There is no separate Start button below the card: the tags of a dictionary are chosen from its tag button (a sheet
with the tags and its own "Start · N cards" button, "Bắt đầu" in Vietnamese), and each dictionary keeps its own tags (`flashmobile.deckPick.<user>` = `{ deckId (the one studied last),
statuses, tagsByDeck }`; the older `{ deckId, tags, statuses }` is read too). The tags chosen for a dictionary show on its card, wrapping onto as
many lines as they need (`TagChips.vue`); the tag button carries the number of tags chosen. The square tile of
a card (with a small list mark in its corner) opens the word list of the whole dictionary. While a dictionary loads its card shows a spinner and
no other card can be started.

Word list auto play (the play button of the square grid): opens one word's popup at a time. With the speaker button beside it on (off by default,
this device only), it reads the Sino-Vietnamese reading, then the meaning, with the voice and speed of the voice settings (the device's own Vietnamese voice when there is no server voice; `lib/listSpeech.ts`), and waits for both before moving on.

Spaced repetition (SRS), off by default (Settings > Display > "Review on a schedule (SRS)"): every Again/Learned answer also
sets when the word comes back, by the server's SM-2 schedule (Again = tomorrow; Learned = 1 day, then 6, then interval × ease, at most a year).
The schedule is kept even while the switch is off, so turning it on later has data. With it on, the deck card shows "N due" (in the
counts line, orange) and starting a dictionary puts the due words first — including due words that are already Learned, even when the
status filter leaves Learned out. The reset dialog has "Also forget the review schedule (SRS)". Reordering is the pure function in
`src/lib/dueOrder.ts`; the day sent to the server is the device's local day (`localDay()` in `api.ts`).
Statistics (menu > Statistics, `/stats`, `StatsView.vue`): the streak of days studied in a row (and the best), the cards answered
today / in 7 days / in 30 days with the share Learned, a 16-week activity grid (one square a day, Monday at the top, four greens by the
share of the busiest day), the SRS reviews of the next 7 days (shown with SRS on) and the share Learned per deck. An admin has two
tabs: **Mine** and **Everybody** (`StatsOverview.vue`: one line per user over the last 90 days, last day studied, streak, cards today / 7 /
30 days, share Learned, reviews due; sort by idle longest, busiest week or name). A line of that table, or the chart button of a row on
the Users screen, opens that user's statistics in a sheet from the bottom (`UserStatsSheet.vue`, same overlay as the access panel);
the body is the shared `StatsPanel.vue`. `/stats?user=<name>` still opens one user directly. Online only
(`GET /api/stats`, days on the device's clock); the sums and the grid are pure functions in `src/lib/stats.ts`.

"Hard words" (any SRS setting): a red card under "Review today" when some words are forgotten again and again (server rule:
missed at least 3 times and at least once per two times right, where a miss is Again in a study run or a wrong / skipped answer
in a finished test; the list shows "missed N · right M") starts one run with them, hardest first (`GET /api/hard`, `PendingStart.hard`).
The Statistics screen lists the ten hardest with a "Study hard words" button.

"Mixed-up words" (Statistics screen, `mixups` of `GET /api/stats`): the pairs of words taken for each other in finished tests, one
above the other. "Practise the pairs" starts an ordinary test over several decks (`PendingTest.pairs`; only the decks of those words are loaded; `buildPairQuiz` in
`lib/quiz.ts`): each word of a pair is asked once, in the kind of question they were mixed up in, with the other word always on
offer. The answers are saved like any test, and telling a pair apart 3 times takes it off the list (server rule). After a wrong
answer every test now also shows the word that was picked, under the right one.

Study by ear (`views/ListenView.vue`, `settings.studyListen`, synced; the "Listen" button of the study screen top bar or Settings >
"Study by ear"): the run being studied is asked one word at a time, read aloud, and its meaning is picked from four
(`lib/listenQuiz.ts`; the wrong meanings come from the run and from its decks, at most three, as for a test). A word that cannot be
heard (a single kanji, an English word) is shown written. Right = Learned, wrong or "I do not know" = Again (the word comes back at
the end of the run), so progress, SRS, today's New words and Hard words follow as with the buttons. `StudyLoadView` shows it while
the run lasts; the finished run, and a run of one or two words, go back to flip cards. Its look is the test screen's: the question
CSS moved from `TestView` to `src/quiz.css` (everything under `.quiz`).
The switch on top (also in Settings while "Study by ear" is on; `settings.listenAsk`, synced) chooses what is asked: `meaning` (hear the
word, pick its meaning; the default), `word` (hear it, pick the written word) or `recall` (see the meaning, pick the word; nothing is read
before the answer). With `word`, a word that cannot be heard is asked as `recall`. Changed before the answer it asks the same word again
at once; changed while the answer shows it applies from the next word.

Often missed strokes (`lib/strokeMisses.ts`, localStorage `flashmobile.strokeMisses.<user>`, this device only): a stroke refused in a
handwriting practice counts once per writing (also when it is given up; not when "My stroke was right" is used). From two on, the
practice warns when that stroke is next (the reason, never the shape) and the Statistics screen lists the kanji with a button to write
it again. Written right at the first try, without the outline or the hint, it goes down by one.

Daily goal (Settings > Display, Off / 10 / 20 / 30 / 50 / 100 cards, `settings.dailyGoal`, synced): the deck screen shows a bar
"today N / goal" (from `GET /api/stats`, online only), green when reached; the Statistics "Today" tile says "of N".

A study run saved on the device is per user and reloaded when the user changes without a page reload; a saved run with a word of
a deck the user may no longer use is dropped when the study screen opens (`StudyLoadView`, offline it stays).

"Review today" (SRS on, something due): a card at the top of the deck list ("N due · from M decks", orange tile) starts one run with
the due words of every deck the user may use (`GET /api/srs/today`, earliest due first, at most 200). It is online only (the server works
out the due list); grading is the same as in a deck run. A run that mixes decks has no Test button. If nothing is due any more when it
loads, the app goes back to the deck screen (`PendingStart.review`, `loadReviewRun` in `src/lib/startDeck.ts`).

SRS suggestion (SRS off, the default): a slim card on the deck screen (the daily goal's card, `data-testid="srs-prompt"`) says what
spaced repetition does ("each day: the due words, then N new words") with **Turn on** (sets `settings.srsEnabled`, synced; the "Study
today" card shows at once) and **Later** (hides it on this device for this user, `src/lib/srsPrompt.ts`,
`flashmobile.srsPrompt.<user>`; Settings can still turn SRS on). Users who turned SRS on never see it.

"Study today" (SRS on, Settings > New words a day: Off / 5 / 10 / 15 / 20 / 30, `settings.newPerDay`, default 10, synced): the same
card is titled "Study today" and brings the due words first, then what is left of today's New words ("N due · M new"; it also shows
when nothing is due but New words are left). The New words started today are counted on the device per user (`src/lib/newToday.ts`,
`flashmobile.newToday.<user>`): a word counts once, the first time it is answered Again or Learned while still New, in any run. The
server picks the words (`GET /api/srs/today?new=N`, default deck first, word list order). A second device keeps its own count. Off = the
card is "Review today" again.

Kanji sheet: under Components there is a folded **"Kanji with the 糸 radical"** section (`SameRadical.vue`, used by `KanjiBlock.vue`; the title names the radical): the other characters of the dictionary that share the kanji's 部, common ones first, read when the section is opened (`GET /api/kanji/same-radical`); tapping one opens its own kanji. The server only reads the `Radical` field of the copied dictionary, nothing is written to it.

Word details in the word list: the popup opened by a word of the word list (`RelatedDialog.vue` with a `wordId`) also carries that section once per distinct radical of the word's kanji — `銀` and `行` in 銀行 give "Kanji with the 金 radical" and "Kanji with the 行 radical"; two kanji sharing a radical share one section. The kanji records come from the cached `GET /api/kanji?chars=…` when the popup opens, and the groups from `src/lib/radicals.ts` (`radicalGroups`); a kana-only word, or a dictionary without radicals, shows no section. Popups opened from a related word or a compound (no `wordId`) do not read the list.

Hán Việt → On hint: the Details of a card, the kanji block (`KanjiBlock.vue`, so both the kanji popup and the kanji sheet), the word popup (`RelatedDialog.vue`) and the feedback after a Test question show the Hán Việt ↔ On pair the dictionary already has, with a short rule (`h → g · -oc → -ku`) and, where there is one, an example word. `src/lib/hanvietOn.ts` splits the Hán Việt syllable and prints a rule only when the real `Onyomi` matches it; `src/lib/kanjiLookup.ts` shares one `/api/kanji` request between the card, the popup and the test. It never guesses a reading: a kanji without a Hán Việt or an On reading is left out, and a word that reads with a kun or a special reading gets no "used in this word" mark. Nothing is written to the dictionary. The five texts of the hint (the kanji, the Hán Việt sound, the On reading, the rule and the example) have their own entries in Settings > Card Style, in the Back and Kanji sheet previews. Every non-compact row (the Study Details and the word popup) ends with a small **How it maps** button; it opens a guide for that character's Hán Việt sound: the sound split into its starting sound and ending, the On initials/endings the hint tables allow, every On reading of the character with the "used in this word" mark, and the Go-on/Kan-on note. The compact hint in the kanji block and the Test feedback has no button. The guide is client-only (`hanVietOnGuide()` in the same lib), uses the records already loaded, and never invents a reading. It also has a **Learn all sound rules** view: a 3-step guessing method, common starts and finals, coda groups, 14 easy pairs, two On groups, and folded full tables (25 starts, 80 finals) with real examples generated from the JA dictionary (`src/lib/hanvietOnExamples.ts`). The reference is content of the same sheet (no second overlay); neither the app nor the one-off generator writes the dictionary.

The stroke-order player has a pencil button for **handwriting practice**. It opens a screen of its own in place of the
sheet's content (like a component opened from the graph, with a Back button; `KanjiPractice.vue`) that holds only the question (Sino-Viet
sound, meaning, readings, number of strokes, the parts under a folded "Memory hint") and a big drawing area (`StrokePractice.vue`), not the
kanji itself: it is written from memory, and the kanji shows up when the writing is finished or when the faint outline is turned on.
Each stroke is checked when the finger lifts (`src/lib/strokeMatch.ts`): its direction, its place and its rough shape against the KanjiVG
stroke (the quality of the line is not judged). A right stroke is replaced by the clean one (green flash); a wrong one makes the frame shake
and flash red, stays red with a dot where it began, and the right stroke is drawn in green with its number, a start dot and an arrow at its
end, plus a short reason (wrong direction, shape or place, too short / long, or a stroke that comes later). Writing from memory that happens
from the second wrong try on a stroke; with the outline on, at once. Buttons: faint outline on/off (trace), show the next stroke, start
again. Finishing is shown by a red seal on the kanji (合 = no wrong stroke and no peeking at the outline or the hint button, 済 = done) with
a ✓ count and a ✗ count of wrong tries, not by a sentence.
It is meant to feel like writing with a brush: with a mouse (or a pen) the pointer is a brush drawn in the picture, its tip where the ink
goes, a little spread while it is down; the stroke being written is thick where the hand is slow, thin where it is fast, and swells at the
start (`src/lib/brushStroke.ts`). When the check refuses a stroke that was right, "My stroke was right" accepts it and keeps it, with the
reason it was refused, on this device only (`src/lib/strokeSamples.ts`, up to 300; Settings > Handwriting, admin only, copies them out as JSON or clears
them) to tune the check with. Settings > Handwriting also sets how strictly strokes are checked (Strict / Normal / Loose = tolerance
0.8 / 1 / 1.4); that choice, like the tooltip switch, stays on the device and is not synced to the server. The leniency is the `tolerance` argument of `matchStroke` / `judgeStroke`
(1 = default, higher forgives more).

Step-by-step guide (local run, build, deploy) in Vietnamese: [`../HUONG-DAN.md`](../HUONG-DAN.md).

- **Người dùng & quyền truy cập (chỉ admin)** — mục **Người dùng** trong menu (glyph 人, nền tím; **không còn trong Cài đặt**; chỉ hiện khi `GET /api/me` trả `admin: true` và `manageUsers: true`, tức server có user store D1 hoặc bộ nhớ local):
  - `views/UsersView.vue` (`#/users`): màn **rộng toàn chiều ngang** (không còn giới hạn 1100px), hai thẻ **Bộ thẻ mặc định** (`DefaultDecksCard`) và **Giọng đọc mặc định (mọi người)** (`DefaultVoiceCard`, 3 phần, ElevenLabs/Google hai cột) **ngay trên danh sách**, không còn trong Cài đặt; card danh sách có header **User list** kèm icon, chip lọc **Tất cả / Hoạt động / Đã khoá** mang luôn số đếm (chấm màu + số đậm; không còn ba thẻ đếm riêng), ô tìm kiếm **ngay bên phải chip Đã khoá**, nút **Tạo người dùng** ngoài cùng bên phải (điện thoại: search một hàng, nút một hàng full chiều ngang) (component `DefaultDecksCard.vue`: chọn các deck mà **mọi user thường** đều thấy; tiêu đề **Default decks** bên trái, **số deck đang chọn** ngay bên phải tiêu đề với **nền tím `defaultdeck`**; các chip và nút **Lưu** nằm **cùng một dòng**, nút ở cuối bên phải, tự xuống dòng trên màn hẹp; lưu qua `PUT /api/default-decks`; sửa xong cột Bộ thẻ đổi ngay), chip lọc **Tất cả / Hoạt động / Đã khoá** có nền riêng (xanh `info`, xanh lá `success`, đỏ `error`), dòng người dùng (bảng trên desktop, card trên điện thoại) với cột **STT** (1, 2, …; trên điện thoại số nằm cạnh tên), **Đăng nhập gần nhất** (Hôm nay/Hôm qua/N ngày trước/ngày), **Bộ thẻ** (mỗi bộ **hiệu lực** = default trừ deck đã bỏ + deck cấp thêm là một **chip có nền**: tím `defaultdeck` cho default, nền trung tính cho deck cấp thêm; *Tất cả bộ thẻ* / *Không có bộ thẻ* là chữ trạng thái) và **Giọng đọc** (mỗi nguồn một **chip nền riêng**: ElevenLabs cam, Google xanh `info`, Thiết bị trung tính; Thiết bị luôn có + provider nếu admin cấp; chip giọng **mặc định riêng** có sao `mdi-star` và viền primary), lấy từ `/api/access` và làm mới sau khi lưu quyền; **tên user là link** (gạch chân, màu `--forest`, hover đổi màu) mở **popup Sửa tài khoản** (`EditAccountDialog.vue`: đổi tên, đặt lại mật khẩu; **khoá/mở và xoá ở hàng dưới, khoá bên trái xoá** — giống chức năng ở trang sửa nhưng ngay tại danh sách), **icon bánh răng ngoài cùng bên phải** mở panel quyền của user, bút chì vẫn mở trang cập nhật đầy đủ. Card danh sách dùng nền `surface` (trắng ở theme sáng) với header xám nhẹ và hàng chẵn/lẻ xen kẽ màu (zebra, primary mờ), tách khỏi nền trang. Admin không nằm trong danh sách. `/tests/access` cũ chuyển về `#/users`.
  - `views/UserFormView.vue` (`#/users/new` và `#/users/:user`): tạo người dùng (nick + **một ô mật khẩu**, không nhập lại) hoặc cập nhật (đổi tên, đặt mật khẩu mới — để trống là giữ; cảnh báo đổi tên vì dữ liệu chuyển theo). Trang sửa có ba thẻ bên phải: **trạng thái + Khoá/Mở khoá**, **Quyền truy cập → Quản lý quyền**, **Vùng nguy hiểm + Xoá người dùng**. Xoá chỉ xoá đăng nhập, dữ liệu học/quyền vẫn giữ. Khoá làm token đang có bị 401 ngay; login khi khoá trả 403 “Tài khoản đang bị khoá”.
  - `components/UserAccessSheet.vue` mở từ nút chìa khoá (hoặc `#/users?access=<nick>`): **panel trượt từ dưới lên, rộng toàn chiều ngang** ở mọi kích thước (overlay tự viết, không dùng `v-navigation-drawer`); nội dung cũng trải hết chiều ngang, header tím nhạt và các mục thành card. Nội dung `components/UserAccessEditor.vue`: tóm tắt trạng thái/đăng nhập gần nhất, nút **Sửa tài khoản** (tonal, mở trang đổi tên/mật khẩu/khoá/xoá; tooltip nói rõ bộ thẻ và giọng đọc vẫn sửa trong panel), **Bộ thẻ** (chip **default** có dấu sao, **màu tím admin** qua theme color `defaultdeck` và chọn sẵn; bỏ một chip default = chỉ người này không thấy deck đó, lưu ở `features.defaultDecksOff`; chip khác là deck cấp thêm cho người này; **Dùng mặc định** xoá cả hai; chip đang chọn nền đặc + dấu check, chưa chọn chỉ viền). User không có dòng `user_access` nhận đúng các default; `Tất cả bộ thẻ` = mọi deck và bỏ qua danh sách bỏ. Trạng thái đếm theo quyền **hiệu lực**. và **Giọng được phép chọn**: ba chip **ElevenLabs / Google Cloud TTS / Thiết bị**, trong đó **Thiết bị hiện sẵn và luôn được chọn** (bấm không tắt); tick thêm provider rồi **Lưu** là cấp thêm. Bên dưới là **Giọng mặc định cho người này** (`features.defaultVoice`, chỉ các giọng đang được cấp + Thiết bị, hoặc *Dùng giọng mặc định của app*); bỏ tick provider đang là mặc định thì tự quay về app default. Giọng này phát cho tới khi user tự chọn giọng khác trong Cài đặt; nếu giọng app default không được cấp, dùng Thiết bị. Nút **Lưu thay đổi** nằm ngay **dưới card Giọng đọc**, cuộn cùng nội dung (không còn dính đáy panel). Đóng khi có thay đổi chưa lưu sẽ hỏi **Bỏ thay đổi?**. Admin luôn thấy mọi bộ thẻ nên không có trong danh sách này.
  - Giao diện dùng theme hiện tại (Light/Dark/Soft Mint/Ocean Blue), `paper-card`/`act3d`/chip; tím `#8e4ec6` chỉ là màu nhấn admin (tile menu, tiêu đề). User thường không thấy mục menu; mở thẳng URL chỉ thấy câu báo admin.
- **Đăng nhập gần nhất**: server ghi `last_login_at` mỗi lần đăng nhập thành công (chỉ cột này); client hiển thị tương đối bằng `src/lib/lastLogin.ts`. Chưa từng đăng nhập → “Chưa đăng nhập”.
- **Giọng đọc có ba lớp**: (1) **Default voice (everyone)** — thẻ `DefaultVoiceCard` trên màn **Người dùng**: chọn provider toàn app + cấu hình voice/model/speed từng provider, nghe thử và usage ElevenLabs/Google; không còn trong Cài đặt; (2) **Giọng mặc định cho người này** trong panel Quyền truy cập (mode trong số được cấp hoặc Thiết bị); (3) **Giọng của tôi** trong Cài đặt user — chỉ chọn trong số voice admin đã cấp, lưu ở `settings.voice` (null = chưa tự chọn). Thứ tự hiệu lực: lựa chọn của user → default riêng → giọng toàn app nếu provider đó được cấp → **Thiết bị**. Server kiểm tra lại danh sách; lựa chọn không còn được cấp thì rơi xuống lớp kế tiếp. Google hết hạn mức: chỉ admin/user được cấp ElevenLabs mới chuyển sang ElevenLabs; user chỉ có Google dùng Thiết bị.
- **Đề giao cho một số người**: màn tạo đề (`NewPaperView.vue`) có mục **Người làm bài**, mặc định **Mọi người**; bỏ chọn để chỉ giao cho một số người. Đề chỉ hiện và chỉ bắt đầu được với những người đó — server lọc, client không cần làm gì.
- **Cache offline**: danh sách bộ thẻ đã tải trước đó vẫn có thể hiện trong lúc mất mạng; server vẫn từ chối mọi thao tác trên bộ thẻ ngoài quyền.

## Run locally

```bash
npm install
cp .env.example .env.development.local   # VITE_API_URL=http://localhost:8787  VITE_LOGIN=true|false  VITE_VOICES_URL=...
npm run dev                      # http://localhost:5173  (start the server first)
npm test
npm run build                    # reads .env.production.local (the Render URL); base "/"
# deploy scripts set VITE_BASE themselves: npm run deploy:cloudflare ("/") / deploy:github ("/flashcard/")
```

Env files: `npm run dev` reads `.env`, `.env.local`, `.env.development*`; `npm run build` reads `.env`, `.env.local`,
`.env.production*`; later files win. `.env.example` is never read. Values are baked in at build time.

`VITE_VOICES_URL` is the host of the MP3 voice files: the sibling [`../voices`](../voices) folder, deployed as the separate
`tango-voices` Worker (see `../voices/README.md`). It is baked in at build time. When it is empty or unset the app still
requests `${BASE_URL}voices/`, but this repo no longer ships a `public/voices` folder: set `VITE_VOICES_URL` for any voice
file to be found. The voice files are not part of this build.

`VITE_LOGIN=false` runs against a server with `AUTH=off` (then `VITE_API_KEY` must match its `API_KEY`). With the
default `true` the app asks for a username and password; the production server uses `AUTH=local` with `LOCAL_USERS`
(`alice:pw1`). The `users` tab of the Google Sheet is only for the legacy `PROGRESS_STORE=sheet`.

Open the dev URL on your phone through your PC's LAN address (`npm run dev -- --host`) while the server runs
with `CORS_ORIGIN='*'`.

## Deploy

Both hosts are published from one command in `client/`:

```bash
npm run deploy              # typecheck, then Cloudflare and GitHub Pages
npm run deploy:cloudflare   # Cloudflare only (base "/", output dist)
npm run deploy:github       # GitHub Pages only (base "/flashcard/", output dist-github, gh-pages branch)
```

The scripts set `VITE_BASE` themselves; do not set it by hand. They read `.env.production.local`
(`VITE_API_URL`, `VITE_LOGIN`, `VITE_VOICES_URL`).

GitHub Pages must be set to **Deploy from a branch** > `gh-pages` / root. The optional
`.github/workflows/pages.yml` is manual only (`workflow_dispatch`): it runs `npm test`, builds with the repository
name as the base and publishes through Actions. Normal deploys use `deploy:github`.

Then on the server set `CORS_ORIGIN=https://<user>.github.io` and on Android Chrome open the site > menu >
**Add to Home screen**.

A flaky e2e test: `E2E_SLOW=6 npx playwright test <spec> --repeat-each=5` runs the browser 6 times slower. To read the Details of
a card in a test use `openDetails(page)` (`e2e/fixtures.ts`): the previous card stays in the page while it slides away.

## Behaviour worth knowing

- Test (`views/TestView.vue`, `lib/quiz.ts`): the test button of a deck opens a sheet (tags, number of questions including "All", which kinds, optional status filter) and starts a multiple-choice test of that deck. Three kinds: a word is shown and its meaning is picked, a word is heard and the Japanese word is picked, or a word is shown and its reading is picked (a single kanji is only asked by meaning and reading). A question can be skipped, and the test ended early (what is left stays "not done", not wrong). The wrong answers are other words of the deck that look alike, drawn at random for each new test. The whole test (questions and options) is saved to the server (D1) when it is made, each answer as it is given, and it is marked done at the end, so it can be left and continued from any device. The Tests screen (`views/TestHistoryView.vue`, `/tests`) lists unfinished tests (Continue), tests assigned by an admin (with attempts and best score) and finished ones, split into the attempts at assigned tests and the tests the user made, with the score by kind; a finished attempt at an assigned test names the admin who made the paper (`papers.by`) when that paper is still in the list; an admin also gets the "+" button for a new paper (`views/NewPaperView.vue`, `/tests/new`) and the results screens (`AllResultsView.vue` with by test / by person / matrix, `ResultsView.vue`). In `ResultsView.vue` the admin opens a person's attempt (the chevron of an attempt) to see every question with the word, what that person picked and which words they missed. The list is read from the server, not cached. When an admin deletes a paper, every attempt of it (done or still being taken, of every user) is deleted with it on the server: it leaves each person's history at once, and a person taking it sees nothing of it after a refresh. A user deleting one of their own tests deletes that test with its answers only. The Details of a study card, and the word popup of the word lists (`lib/testStat.ts`), show how often the word was tested in finished tests and how often it was wrong (skipped questions are shown apart). Steps that could not be sent wait in a per-user queue in localStorage (`flashmobile.testQueue.<user>`) and are resent in order.
- Icons (`src/icons/`): the Material Design Icons font cut down to the icons whose full name (`mdi-...`) is written in `src/`, plus the ones Vuetify uses itself. After using a new icon run `npm run icons` and commit the two files; `test/icons.test.ts` (also run by `npm run deploy`) fails when they are out of date. Never build an icon name out of pieces.
- Code splitting (`src/router.ts`): the login, deck list and study screens (with Listen) are in the main bundle; Test, Tests, new paper, results, Stats, Settings, Users and the user form are separate chunks loaded the first time they open. The service worker precaches every chunk, so they open offline too. If a chunk of an old build is gone after a deploy, the app reloads once to the new build at the route being opened (`lib/chunkReload.ts`; the `sessionStorage` key `flashmobile.chunkReload` holds that route and stops a loop). Still missing: `ScreenLoadError` with a Retry button instead of an empty page; it also tries again when the phone is back online.
- A free Render server sleeps: the first load shows "waking the server" for ~30-60 s.
- Every result is queued in the phone's storage, one queue per user (`flashmobile.queue.<user>`), and sent in order with
  that user's token; if the server is unreachable it is retried when the app is opened again or the phone is back online.
  The server ignores a repeat of the same result. Another user who signs in on the same phone never sends (or wipes) it:
  it waits until its own user signs in again. The old shared queue (`flashmobile.queue`) is given to the user signed in
  when this version first runs, or dropped when nobody is.
- Login: `src/auth.ts` keeps the token in localStorage, `src/api.ts` sends it as `Authorization: Bearer`, and the
  `beforeEach` guard in `src/router.ts` sends everyone without a token to `/login`. A 401 from the server signs the user
  out. Nothing else talks to the server.
- **Sign up on the login screen**: the **Create an account** button switches the same form to sign-up (login name + one
  password, 6-200 characters, with a hint that there is no email reset). `POST /api/register` creates a normal user and
  signs it in at once. The account has **no access row**: it gets the global default decks and, because it has no voice
  grants, the **device voice** (the app default provider is not allowed for it) until an admin grants more in the Users
  screen. Registration is
  rate limited (5 per 10 minutes); the button shows a clear message when the server has no user store or the name is
  taken. The **Create an account** switch is a tonal info button (blue background, secondary to the green Sign in).
  The login/sign-up screen uses the default light theme; the person's own theme is loaded again after sign-in. A small
  **Tiếng Việt / English** switch under the title (flag icons only; the selected flag has the blue `info`
  highlight) changes the app language on the login screen; **English is the default**. A flag the person actually picks **becomes the account's language** when they sign in
  (also for an existing account): it is applied after the settings are pulled, saved on the server, and shown in
  Settings; a new account keeps it as its first setting. If they do not touch the picker, the account's saved language
  is kept.
- Settings follow the user: the server keeps a copy per user (pulled after login), and this device keeps one copy per
  user in localStorage (`flashmobile.settings:<user>`, see `src/settings.ts`). Another person signing in on the same
  browser starts from the defaults, never from the previous person's copy; when the server has nothing for them yet,
  those defaults are what get saved first.
- Speech: the speaker reads only the word (kana reading if any). The admin picks one of three voice modes in the
  **Default voice** card on the Users screen (next to **Default decks**): ElevenLabs, Google Cloud TTS, or the device voice.
  The card is always open and split into three parts: the voice source (chips plus one two-column ElevenLabs/Google panel),
  saving voice files, and skipping the cache. `src/lib/speech.ts` asks the server for the MP3 of the selected
  provider, keeps each one in Cache Storage (so a word is paid for once, and plays offline; the cache name carries the
  provider and voice version), and uses the device voice when the mode is "device" or the server has no voice. While a
  word plays the speaker takes the colour of its source and a short note names it (`src/lib/voiceBadge.ts`). A cached
  word keeps `x-voice-origin` and `x-voice-url` headers, so DevTools > Application > Cache Storage shows where it was
  fetched from.
- Web (mouse): arrow buttons at the card's sides and mouse drag change the word (a drag on the front of the card never
  selects its text; select and copy from the Details); keys: Left/Right change the word, Up opens the details,
  Space/Enter flips the card, 1/2 answer Again/Learned, A toggles auto play, P speaks.
