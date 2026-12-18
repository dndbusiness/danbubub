# מפת השדות של ה-CRM — מדריך עבודה ל-Claude

> המטרה: כשדן מבקש "תרשום X", "תשנה Y" או "למה Z מציג את זה", סשן חדש של Claude יודע **איפה זה במסך, באיזה אוסף ושדה, ואיזה קוד מחשב את זה** — בלי לסרוק 18K שורות.
> המקור: `crm/harel-crm.html` (הדף כולו, vanilla JS), `public/crm-shim.js` (החיבור לשרת), `app/api/crm/**`, `lib/crm/**`, `lib/rules/change-guard.ts`, `lib/jobs/**`.
> אין כאן נתוני לקוחות. כל הדוגמאות כלליות. מספרי שורות משתנים — לחפש לפי שם הפונקציה (`grep -n "function vClient" crm/harel-crm.html`).

---

## 0. איך הדף בנוי (חצי דקה)

| מה | איפה בקוד | הערה |
|---|---|---|
| מצב גלובלי | `const S = {...}` | כל אוסף הוא `Map` ב-`S.<coll>` (למשל `S.clients.get(id)`). `S.settings` = המסמך `settings/main`. `S.f` = מסננים ותתי-לשוניות של המסך. `S.view = {tab, clientId}` |
| רשימת האוספים שנטענים | `const COLL = [...]` | בשרת נוסף `aiJobs`. `OWNER_READ` = אוספים שרק owner/admin טוענים (כספים, שכר, פרייבט…) |
| כתיבה | `async function write(path, data, how='set'\|'update', opt)` | `write('clients/'+id, {...}, 'update')`. בשרת עובר ל-`/api/crm/write` (דרך `crm-shim.js`) ונשמר בטבלה `crm_docs(coll, doc_id, data, deleted_at)` |
| מחיקה | אין מחיקה פיזית | תמיד `deletedAt: stamp()` (+ `deletedBy`). `live(S.x)` = בלי המחוקים |
| ציור | `function render()` | מפת המסכים: `const V = { day:…, home: vHome, clients: vClients, client: vClient, leads: vLeads, lead: vLead, intake: vIntake, tasks: vTasks, money: vMoney, books: vBooks, private: vPrivate, marketing: vMarketing, lenders: vLendersTab, wa: vWaTop, forms: vForms, pdfedit: vPdfEdit, service: vService, reports: vReports, settings: vSettings }` |
| ניווט | `go(tab, clientId)` | משנה `location.hash`. לחיצות: `data-tab="..."`, `data-client="<id>"`, `data-go="tab:sub"` |
| טפסים (מגירות) | `drawer(title, body, onSave, extra, saveLabel)` + `fi` / `fs` / `ft` / `dl` | כל `form*` בונה מגירה. ה-`name` של השדה = המפתח ב-`d` ב-onSave |
| לחיצות | `document.addEventListener('click', …)` גדול (~שורה 17250+), ו-`switch (d.act)` (~17900+) | `data-act="newTx"` → `case 'newTx'` |
| שינויים בשדות (select/checkbox) | `document.addEventListener('change', …)` (~18290+) | למשל `el.id === 'cStage'` |
| חברות (divisions) | `DIVS = ['finance','realestate']` | `finance` = הר-אל פתרונות מימון, `realestate` = הר-אל השקעות. `S.division` = `'all'` / אחת מהן. כספי השקעות נשמרים באוספים נפרדים (`reTx`, `reExpenses`, `rePlanned` — ראו `RE_SPLIT`) ומתמזגים בדף ל-`S.transactions` וכו' |
| חותמת זמן | `stamp()` | ISO. `today()` = YYYY-MM-DD בשעון מקומי |
| סכומים | `r2()`, `n()`, `money()`, `plain()` | `money()` צובע שלילי באדום |

**תפקידים** (`applyRole`, `ROLES`): `owner` (דן) · `admin` (שתי החברות) · `admin_re` (השקעות בלבד) · `partner` (שותף פתרונות — ניסים) · `center` (מוקד — רואה רק לידים/משימות שלו). הרשאות לפי אזור: `AREAS` + `settings.users[].perms`. `S.isDan`, `S.isOwner`, `S.isPartner`, `S.isCenter`, `S.canWrite` (עריכת כספים/לקוחות), `S.canTask` (עבודה שוטפת), `S.canClient`. "כספים / לוח בקרה / הנה״ח" — רק דן נותן (`DAN_GRANT`). "פרייבט" — דן בלבד, תמיד.

**אחראים (`resp`)**: מפתחות קצרים — `dan`, `hadas`, `nissim` (`RESP_KEYS`), ועוד משתמשים מ-`settings.users` (המפתח = `userKey(u)`). `L.resp[key]` = השם בעברית.

---

## 1. מסכים (לשוניות) — מה מציגים, מה עושים, מה נכתב

כתובות: `#day`, `#home`, `#clients`, `#leads`, `#tasks`, `#forms`, `#money`, `#books`, `#private`, `#marketing`, `#lenders`, `#service`, `#reports`, `#settings` (הרשימה ב-`boot()`). כרטיס לקוח/ליד/הכר-את-הלקוח הם `S.view.tab = 'client' | 'lead' | 'intake'` עם `clientId`.

קישורים עמוקים (`boot()`): `#lead:<id>` (כרטיס ליד) · `#newlead:<טלפון>` (טופס ליד ממולא) · `#call:<id>` (שיחה מהמרכזייה) · `#newuser:<שם משתמש>|<שם תצוגה>|<מייל>|<נייד>` (טופס משתמש בהגדרות) · `#do=<base64url>` (קישור הכנה — סעיף 3.4).

### 1.1 היום שלי — `#day`
- **רנדר**: `approvalsCard()` + `myDecisionsCard()` + `vDay()`; סגירת יום: `vDayClose()`.
- **מציג**: משימות שלי (באיחור / היום / בהמשך), תיקים שלי שהצעד הבא שלהם הגיע (`c.nextAction.date`), "ממתין לאישורך" (אוסף `approvals`), "ההחלטות שלי" (דן בלבד, `decisionItems()`), ימי הולדת (`birthdaysCard`), שיחות חזרה שנקבעו (`leads.callback`), ממוקד לפי תפקיד (`dayFocus()`: מכירות / תפעול / הכל).
- **פעולות**: ✓ משימה (`data-taskdone`), "סגור יום ושלח סיכום" (`finishDay`) / "סגור בלי מייל".
- **כותב**: `tasks` (status/doneAt), `days/<userId>__<date>` (answers, openedAt, closedAt, emailed), `approvals` (החלטה), `settings.decisions` (✓ הוחלט).

### 1.2 לוח בקרה — `#home` (בעלים)
- **רנדר**: `vHome()` → `vDash(d)` (דשבורד שמור מ-`settings.dashboards`) או `vHomeBase()` (פתרונות) / `vHomeRE()` (השקעות).
- **מציג**: רווח לחלוקה / תפעולי לחודש (`pnl()`), שורת "היום" (`todayRow()`: יתרה בבנק `settings.openingBalance` + מסגרת `settings.creditLine`, נכנס/יוצא השבוע מ-`forecastItems`), 💼 יתרות מחוץ לבנק (`walletCard()`), יעד חודשי (`settings.targets`).
- **פעולות**: "הזן יתרה בבנק" (`setOpening` → `formOpening`), קופות 💼 (`data-walset/walpay/waldep/walnew`).

### 1.3 לקוחות — `#clients`
- **רנדר**: `vClients()` → `vClientsInner()`; תצוגות: לוח (`vClientBoard`), לפי מנהל תיק בגוף (`vClientMgr`), גבייה פתוחה (`vCollDash`). `S.f.clientView`.
- **מסננים** (`S.f`): `clientQ` (חיפוש חופשי — שם, טלפון, תגית, הערה; "לא אושר"/"בוטל" בטקסט מוסיף סטטוסים), `clientStatus` (ברירת מחדל `open`), `clientStage`, `clientTag`, `clientResp`, `clientAppr`, `clientKinds` (☐ כנגד נכס / עסקים / פרטיים / רכב — `clientKind(c)`, נשמר בדפדפן), `hideTail` ("הסתר בביצוע"), `clientMgr`.
- **חשוב**: חיפוש לפי שם מוצא גם כרטיסים שהסתיימו / בוטלו / מוסתרים (e2e-client-search). אם "לקוח נעלם" — לבדוק `status`, `hideTail`, `deletedAt`, `mergedInto`.
- **פעולות**: + לקוח (`newClient` → `formClient`), "צור תיקיות לכולם" (`mkFolders`, דרייב).

### 1.4 כרטיס לקוח — `#client` (`S.view.tab='client'`)
- **רנדר**: `vClient(id)`. חלקים: כותרת + `signedBanner` (✍️ נחתם הסכם), `caseSummaryCard`, ניהול (`cResp`, `cApproval`, `cStage`, `cStatus` — selects), ציר התהליך (`procCard(c)`), "הצעד הבא" (`naText`/`naDate` → `saveNext`), אריחי כסף (`clientMoney(c)`: שכ״ט, נגבה, פתוח לגביה, תרומה נטו — בעלים בלבד), צפי תשלום (`data-paydate`, `data-payamt`, `data-payconf`), משימות פתוחות על התיק, הגשות לגופים (`submissions`), "📋 הגשה לגוף" (`subFlowFor`), מוכנות להגשה, הערכת שווי (`valOpen`), ניתוחי Claude, תנועות, פניות שירות, דגשים והערות (`cnoteAdd`), יומן (`log`), סקר שמאים (`apprSurvey`), וואטסאפ (`data-wacli`).
- **פעולות עיקריות**: עריכה (`editClient` → `formClient`), + תגית (`formTag`), + משימה לתיק, + פנייה, + הגשה (`addSub` → `formSub`), מנהל תיק בגוף (`formSubMgr`), "לאישור דן" (`data-needsdan` → `files/<cid>.needsDan`), "הכר את הלקוח" (`data-intake`), "שליחה לחתימה" (`data-formsfor`), מדף + סיבה (`holdReason`), "+ עסקה חדשה ללקוח" (`newDeal` — מגדיל `caseNo`, הקודמת ל-`history`), חוסר להעברה לקרן (`setFund` → `formFund`), פעימות (`addInst`), "סגור עם פער" (`data-settle` → `settledAt`) / "פתח מחדש" (`data-unsettle`), ארכוב (`archiveClient`).
- **כותב**: `clients/<id>` (כמעט הכל), `tasks`, `transactions` (תקבול/הוצאה מהכרטיס: `payIn`/`payOut`/`data-txclient`), `files/<cid>`, `intakes/<cid>`, `valuations`.

### 1.5 לידים — `#leads`, כרטיס ליד — `#lead`
- **רנדר**: `vLeads()` עם `S.f.leadView`: `list` (תור — `vLeadsList`), `board` (לוח — `vLeadBoard`), `credit` (זיכויים — `vLeadCredit`), `day` (סיכום יום — `vLeadDay`), `calls` (`vCalls`), `wa` (`waHub`), `warm` (🔥 חימום — `vWarm`). כרטיס: `vLead(id)`.
- **מסננים**: `S.f.leadSt` (todo/…), `leadQ`, `leadType`, `leadChan`, `leadGrade` (A/B/C), `leadAmt` (מעל 100K/150K/200K/לא ידוע — `LEAD_AMT`), `leadLoans` (`LEAD_LOANS`), `leadPer` (תקופה).
- **בכרטיס**: סטטוס (`data-leadstage`), אחראי (`data-leadresp`), חברה (`data-leaddiv`), מעקב הבא (`data-leadfollow` → `followUp`), פעולות מהירות (`data-leadquick` — אין מענה/פולו אפ/לחזור מאוחר יותר/…), "חתם — פתח לקוח" (`data-convert`), "קשר ללקוח קיים" (`data-linklead`), "הכר את הלקוח", "שלח לחתימה" (`toSign`), ↗ WISE (`wiseBtn`), מחיקה/בקשת מחיקה (`data-leaddel`), הערה ליומן (`data-leadnote`), פרטים (`data-leadf` = name/phone/email/city), אימות פרטים (`leadVerifyCard` — תסריט `settings.verifyScript`), סיווג פנימי (`leadGradeCard`), "מה אפשר להציע" (`leadOfferHtml`), כפילות (`leadDupCard`), היסטוריה (`leadHistCard`).
- **כותב**: `leads/<id>` דרך `leadPatch(id, patch, text)` (מוסיף `stHist`, `stageAt`, `log`, ומסנכרן משימות `leadTaskSync`/`leadFuTaskSync`).

### 1.6 הכר את הלקוח — `#intake`
- **רנדר**: `vIntake(cid)`. עובד גם על ליד וגם על לקוח (`intakeWho(id)`); המסמך `intakes/<אותו id>`.
- **מציג**: לווים, הכנסות, הנכס והבקשה, אשראי ו-BDI, מטרות, שכ״ט, התאמת גופים (`fundMatch`, `FUND_KB`), פערים (`intakeGaps`), רשימת מסמכים (`intakeDocs`), יחס החזר (DTI).
- **פעולות**: "חתם — העבר לתפעול" (`intakeSign(id)` — יוצר `clients/<id>` מהליד, `leads.stage='won'`, `procFromSale`), שליחת רשימת מסמכים במייל/PDF, ✨ מילוי מ-Claude (הצעה בלבד), סוג (`data-ikind`: car/private/business), קרן לעסקים (`data-bizpick`).
- **כותב**: `intakes/<id>` (כל שדה `data-ik="path.to.field"`), ובסוף `clients`, `leads`.

### 1.7 משימות — `#tasks`
- **רנדר**: `vTasks()`; תצוגות `S.f.taskView`: `lanes` (מסלול לכל אחראי — `vLanes`), `bucket` (באיחור/היום/… — `S.f.taskBucket`).
- **פעולות**: + משימה (`newTask` → `formTask`), עריכה (`data-edittask`), ✓ (`data-taskdone`; משימה על לקוח פותחת `nextTaskDrawer` — "המשימה הבאה ולמי"), ⏰ שעון מעורר (`alarm`), טיימר (`data-tasktimer`).
- **כותב**: `tasks/<id>`, ו-`clients.nextAction` כשנקבעת משימה הבאה.

### 1.8 כספים — `#money` (בעלים; שותף רואה dash/pnl/tx/settle)
- **רנדר**: `vMoney()`; תתי-לשוניות `S.f.money` (`data-money`):
  | מפתח | שם במסך | פונקציה |
  |---|---|---|
  | `dash` | דשבורד | `vFinDash` |
  | `pnl` | רווח והפסד | `vPnl` (חישוב: `pnl(division)`) |
  | `forecast` | צפי לפי תאריכים | `vForecast` (`forecastItems`) |
  | `tx` | תנועות | `vTx` (מסננים `txQ`, `txNature`, `txMonth`) |
  | `cash` | תזרים שבועי | `vCash` |
  | `month` | מפת החודש | `vMonthMap` |
  | `settle` | התחשבנות (פתרונות) / התחשבנות שותפים (השקעות) | `vSettle` / `vSettleRE` / `vInvSplit` |
  | `fixed` | הוצאות (קבועות + התחייבויות) | `vExpenses` |
- **פעולות**: + תנועה (`newTx` → `formTx`), + רישום מול ניסים (`nissimEntry` → `formNissim`), + תקבול/תשלום מתוכנן (`newPlanned` → `formPlanned`), + הוצאה קבועה (`newExpense` → `formExpense`), התחייבויות (`data-accadd` / `data-accrecur` / `data-accpaid`), 📍 נקודת התחשבנות עם ניסים (`nisPointCard`), 💾 שמירה שבועית לדרייב (`nisWeekNow`), כפילויות (`data-dupdel`, `data-dupok`).

### 1.9 הנהלת חשבונות — `#books`
- **רנדר**: `vBooks()`; `S.f.books`: `invoices` (חשבוניות וקבלות), `invctl` (בקרת חשבוניות — `vInvCtl`), `vat` (מע״מ ותקציב), `check` (בדיקת הוצאות), `payroll` (שכר — `vPayroll`), `bank` (בדיקת עו״ש — דפי בנק באוסף `stmts`), `export` (לרו״ח). חודש: `S.f.bookMonth`.

### 1.10 פרייבט — `#private` (דן בלבד, דורש סיסמה שוב)
- **רנדר**: `vPrivate()` — עמלות מהגופים לפי לקוח (`privRow(c)`: אחוז `PRIV_RATES`, תנאי תשלום `PRIV_TERMS`, חלוקה חצי-חצי דן/ניסים), פתקים.
- **כותב**: `private/client-<cid>` (rate, base, vat, terms, eventDate, due, received, receivedDate), `private/notes`, `private/osh-<cid>`, `private/eodFin`.

### 1.11 שיווק — `#marketing`
- **רנדר**: `vMarketing()` → `vMarketingDiv(div)`; `S.f.mkt`: `cost` (עלות לפי קמפיין — `vCost`), `funnel` (`vFunnel`), `roi` (`vRoi`), `compete` (מתחרים — `vCompete`, `settings.competitors`), `campaigns` (`vCampaigns`), `import` (העלאת קובץ לידים — `vImport`), `bill` (חשבון לידים — `vLeadBill`), ובהשקעות גם `refunnel`, `pool` (מאגר כוורת — `vPool`, אוסף `kaveretPool`).
- **כותב**: `campaigns`, `leads` (ייבוא), `leadBills`, `settings.leadSheets/leadTerms/leadPackages/leadMonthly/suppliers`.

### 1.12 גופים ומימון — `#lenders`
- **רנדר**: `vLendersTab()`; `S.f.lendView`: `dash` (📊 ציר הגשות — `vSubsDash`), `subs` (סטטוס בקשות — `vSubsStatus`), `balloons` (🎈 — `vBalloons`), `remort` (🏠 נדל״ן ← משכנתא — `vReMortgage`), `signs` (מסמכים לחתימה — `vSignDocs`), `bodies` (גופי מימון / יזמים — `vLenders` / `vDevelopers`), `contacts` (אנשי קשר — `vContacts`).
- **כותב**: `lenders`, `contacts`, `clients.submissions`.

### 1.13 וואטסאפ — `#wa` (רק בשרת)
- **רנדר**: `vWaTop()` → `waHub()`; לשוניות `WA_TABS`: שיחות, לא משויכות, 📎 מסמכים (`waDocsView`), 🏦 גופים, מסע לקוח (`waJourneyQ`), 🔥 חימום, 📋 מנהל המשרד, 🧪 בדיקות.
- **כותב מהדף**: `waChats/<phone>` (שיוך ללקוח/ליד, נקרא), `waJourneyQ` (אישור/דלג). **הודעות (`waMsgs`) והודעות לאישור (`waApprove`) — רק השרת כותב** (`lib/crm/whatsapp.ts`, `SERVER_WRITE`).

### 1.14 טפסים וחתימות — `#forms`, עורך PDF — `#pdfedit`
- **רנדר**: `vForms()`, `vSignDocs()`, `vPdfEdit()`. ספריית נוסחים: `settings.signLibrary`, `signTemplates`, `signQuick` (★ שליחה מהירה), `signFixed`, `signTplReview`. החתימה עצמה בשרת (`lib/sign/*`).

### 1.15 פניות שירות — `#service`
- **רנדר**: `vService()`; מסנן `S.f.svc` (open/all/סטטוס). **כותב**: `tickets/<id>` (`formTicket`).

### 1.16 דוחות — `#reports`
- **רנדר**: `vReports()`; `S.f.rep`: `leads` (📊 לידים ועסקאות — `vLeadReport`), `weekly` (`vWeekly`), `monthly` (`vMonthly`), `team` (`vTeamRep`), `units` (`vUnits`), `comm` (עמלות — `vComm`, `settings.commRules/commPaid`), `att` (נוכחות — `vAtt`), `outbox` (יוצא — `vOutbox`).
- כלל 20: הדוח האוטומטי = אותה פונקציה שמציירת את המסך.

### 1.17 הגדרות — `#settings`
- **רנדר**: `vSettings()`. כרטיסים (לפי הסדר): `healthCard`, `decisionsCard(true)`, `auditCard`, `finGapsCard` (מה היה בתאריך ואיננו), `finReconCard`, `aiBudgetCard`, הצוות (`team`), מערכות החברה (`links`), `investSepCard`, רשימות (`partnersRE`, `partnersFin`, `tags`, `sources`, `platforms`), `myPwCard`, `usersCard` (משתמשים והרשאות), `attSettingsCard`, `procOwnersCard` (ציר התיק — מי אחראי לכל שלב), `waBotCard`, `waOfficeCard`, `leadApiCard`, `centerPayAdmin`, `vcStatusCard` (מרכזייה), `wiseCard`, `appraisersCard`, `driveRootsCard`, `pdfTplCard`, `signTplCard`, `statusSetsCard`, `leadTaskCard`, `callScriptCard`, `verifyScriptCard`, `commRulesCard`, `reCfgCard`, סיסמה (`settings.lock`), `vAutomations()`, "התחשבנות פנימית" (`nissimPct`, `lossSharing`, `ownersOnlyCats`), שליפת נתונים (ייצוא).

### 1.18 ניווט מהיר
"הוספה מהירה" (כפתור + בתפריט): `newCall` (שיחת מכירה), `newLead`, `newTask`, `newClient`, `newTx`, `newTicket`. בכותרת: 💬 (`topWa`), ⏱ שעון משמרת (`shiftClock`), בקשת פיתוח (`topDev` → אוסף `devRequests`).

---

## 2. אוספים ושדות

סימון "השפעה": **רווח** = `pnl()` · **ניסים** = `nissimCard()` / `nisSince()` (התחשבנות) · **תזרים** = `forecastItems()` / `vCash` · **🔐** = שינוי/מחיקה דורשים קוד אישור (סעיף 3.5).

### 2.1 `clients` — לקוח / תיק 🔐
טופס עיקרי: `formClient(c)`. מזהה: `uid()`; לקוח שנפתח מליד דרך "הכר את הלקוח" מקבל **את אותו id כמו הליד**.

| שדה | תווית במסך | משמעות / ערכים | השפעה |
|---|---|---|---|
| `name` 🔐 | שם הלקוח | חובה | חיפוש, כל המסכים |
| `division` 🔐 | חטיבה | `finance` / `realestate` | איזה מסכים/חלוקה. השקעות = ציר `re` |
| `resp` | אחראי | מפתח אחראי (`dan`/`hadas`/`nissim`/משתמש) | "התיקים שלי", התראה במייל בשינוי, משימות ציר |
| `ownerId` | (ישן) | userId של בעל התיק | נפילה כשאין `resp` |
| `phone`, `email` 🔐, `extraPhones[]`, `extraEmails[]` | טלפון, מייל, נוספים | | וואטסאפ, שיוך מיילים, זיהוי לקוח בוואטסאפ לפי טלפון |
| `idNumber` 🔐, `address` 🔐, `birthDate` | ת״ז, כתובת, ת. לידה | | מילוי טפסים / חתימה, ימי הולדת |
| `spouseName` 🔐, `spouseId` 🔐, `spousePhone`, `spouseEmail`, `spouseBirthDate` | בן/בת זוג | | טופס "לווה 2" |
| `moreBorrowers[]` | לווים נוספים | `{name,idNumber,phone,email}` (עד 6) | טפסי "לווה 3/4" |
| `source` | מקור הגעה | טקסט חופשי (רשימה `settings.sources`) | דוחות |
| `leadId` | — | הליד שממנו נפתח | המרה, דוח לידים |
| `product` | תהליך / מוצר | `L.product`: `nonbank_mortgage`, `refinance`, `new_mortgage`, `deal_escort`, `business_nonbank`, `state_guarantee`, `car_loan`, `renovation_loan`, `mortgage_declined`, `business_credit`, `vehicle_lien`, `private_loan`, `presale`, `secondhand`, `other` | קובע את סוג הציר (`PROC_OF_PRODUCT` → `procType`) |
| `ctype` | — | סוג מהליד: `נכסים`/`עסקים`/`רכב`/`פרטית` | `clientKind`, `procType` (כשאין product מוכר) |
| `stage` | מיקום בתהליך / שלב | `L.stage`: `prospect`, `signed_collecting_docs`, `submitted`, `approved_in_principle`, `appraisal`, `lawyer_signing`, `execution`, `post_execution`, `completed`. בציר קצר — שמות אחרים (`SHORT_STAGE_LBL`) | קיבוץ ברשימות, לוח, דוחות. בחירה ידנית מאפסת `proc.step` |
| `status` | סטטוס תיק | `L.status`: `open` (פתוח), `hold` (מדף), `won` (נסגר בהצלחה → `stage=completed`), `rejected` (נסגר — לא אושר), `lost` (אבוד), `cancelled` (מבוטל) | `hold`: היתרה לא פתוחה לגבייה ולא בתזרים (`shelf`). `lost/cancelled/rejected`: אין יתרה לגבייה |
| `holdReason`, `shelvedAt` | סיבת מדף | | |
| `approval` | סטטוס אישור | `L.approval`: `approved`, `pending`, `waiting_guarantor`, `finished`, `rejected`, `cancelled` | סינון, לוח |
| `signDate` | תאריך חתימה | YYYY-MM-DD | חלוקת ניסים: תיק "ישן"/"חדש" לפי `finSplit.from` (`clientSignedOn`) |
| `dealType` | סוג עסקה | `DEAL_TYPE`: new/refinance/additional/bridge/other | |
| `prop` | הנכס | `{address,gush,helka,sub,rooms,floor,value,appraisalDate}` | טפסים, הגשה |
| `baseAmount` 🔐 | סכום הבקשה | ₪ | שכ״ט באחוז, פרייבט (`privRow`) |
| `fee` 🔐 | שכ״ט נסגר, נטו | ₪ לפני מע״מ | `clientMoney`: פתוח לגבייה = fee − נגבה |
| `feePct` 🔐 | שכ״ט באחוזים | נשמר כשבר (0.02 = 2%) | |
| `feeFixed`, `feeOpen` | — | מ"הכר את הלקוח" | |
| `collectKey` | סטטוס גביה | `L.collect`: `success_based`, `partial_success`, `in_collection`, `paid`, `completed`, `legal`, `rejected` | תצוגת גבייה |
| `expectedPayDate`, `expectedPayAmount`, `payConf` | צפי / סכום לבנק / כמה לבנות | `payConf`: `sure`/`likely`/`low` (`PAY_CONF`; `low` = לא נספר) | **תזרים**, מפת החודש |
| `closeEta` | צפי סגירה | `{date, conf, at, by}` — נשאל אחרי שלב התוכנית | עד שנענה — הכסף לא נספר בצפי |
| `monthAttributed` | חודש התיק | YYYY-MM; ריק = חודש התקבול הראשון (`attributedMonth`) | ראו CLAUDE.md "שתי אמיתות" |
| `directCostInfo`, `directCostClient` | הוצאות ישירות (מידע / לתשלום הלקוח) | | מידע בלבד; ההוצאות הישירות האמיתיות = תנועות `expense` עם `clientId` |
| `paidBefore` | — | כסף שנכנס לפני המערכת | נספר כ"נגבה" |
| `settledAt` | "סגור עם פער" | חותמת | תיק `won` + `settledAt`: היתרה נמחלת (`writeOff`) |
| `vatExempt` | — | | חישוב "סכום לבנק" |
| `submissions[]` 🔐(קיצור) | הגשות לגופים | `{bank, status, amount, transferredAt, months, balloon, mgrName, mgrPhone, mgrEmail, at}`; `status` ∈ `SUBST`: `prep`, `submitted`, `review`, `approved`, `declined`, `executed` | ציר הגשות, "אושר ב" (`lendersApproved`), פרייבט (תאריך העברה), 🎈 בלונים |
| `lendersApproved[]` | אושר ב | מחושב מההגשות | |
| `checklist[]` | צ׳קליסט מסמכים | `{label, status: 'pending'\|'done'}` | |
| `installments[]` 🔐(קיצור) | פעימות | `{id, amount, vat:'plus'…, due, paid, note}` | צפי גבייה |
| `nextAction` | הצעד הבא | `{text, date}` | "היום שלי" (תיקים שהגיע מועדם), תקציר בוקר |
| `proc` | ציר התהליך | `{type, step, hist:{<step>:{start,done,by}}, plan, appr, gonogo}` | ראו 3.2 |
| `re` | ציר השקעות | `{step, …}` (`RE_STEPS`) | השקעות בלבד |
| `tags[]` | תגיות | רשימה `settings.tags` | חיפוש |
| `log[]` 🔐(קיצור) | יומן | `{at, text, auto, by}` — דרך `logClient(id, text)` | כל שינוי חשוב נרשם |
| `cnotes` | דגשים והערות | | |
| `notes`, `docsNote` | הערות, מסמכים | | |
| `hasFolder`, `driveFolder`, `driveLinks`, `scans[]`, `docCats`, `mailFiles`, `emails[]` | תיקייה/מסמכים/מיילים | | |
| `wiseUpdated` | עודכן בוואיז | bool | |
| `fundDue` | חוסר להעברה לקרן | `{amount, fund, action: proof\|register\|other, date, note, done}` | תזכורת יומית עד `done` |
| `apprSurvey` | סקר שמאים | `{sent:{<appraiserId>:stamp}, q, …}` | |
| `caseNo`, `history[]` | עסקה N / קודמות | | `clientMoney` סופר רק תנועות עם אותו `caseNo` |
| `mergedInto` | — | כרטיס שמוזג | |
| `convertPending` | — | ליד שחתם והשרת פתח לו כרטיס | `signedConvertSweep` משלים משימות ו-WISE |
| `agreementStatus`, `agreementSignedAt`, `agreementFileId` | ✍️ נחתם הסכם | | באנר בכרטיס |
| `waUpdate` | 📲 עדכון אחרון בוואטסאפ | `{text, who, at}` | |
| `deletedAt` 🔐 | — | מחיקה רכה | |

`clientMoney(c)` → `{fee, collected, direct, open, shelf, writeOff, net, txs}`. **נגבה** = סכום `net` של תנועות `income` עם `clientId` ואותו `caseNo` + `paidBefore`.

### 2.2 `leads` — ליד / מתעניין 🔐
טופס ידני: `formLead()`. עדכונים: `leadPatch()`. מגיעים גם מסנכרון טבלאות (`source:'sheet'`), API של ספק (`source:'api'`, `lib/crm/inbound.ts`), שיחת מכירה (`source:'call'`), כוורת, הפניה מנדל״ן (`source:'reMortgage'`).

| שדה | תווית | משמעות / ערכים | השפעה |
|---|---|---|---|
| `name` 🔐, `phone` 🔐, `email` 🔐, `city` | פרטים | | כפילות לפי טלפון (`dupPhone`, 90 יום, פתרונות בלבד) |
| `division` 🔐 | חברה | finance / realestate | סטטוסים שונים לכל חברה |
| `stage` | סטטוס (בסיס) | `L.leadStage`: פתוחים `LEAD_OPEN` = new, noanswer, followup, contacted, checking, thinking, meeting, proposal · סגורים `LEAD_CLOSED` = won, lost, ineligible, duplicate, credit, invalid | תור, לוח, דוחות, משימות |
| `sub` | סטטוס מפורט | מפתח מ-`stageDefs(div)` (ברירת מחדל `DEFAULT_SETS`, נערך ב-`settings.statusSets`): למשל `fin_later` (לחזור מאוחר יותר → תזכורת בעוד שעה), `fin_waiting`, `fin_agreement` (נשלח הסכם), `fin_fee_high`, `fin_checked_inelig`, `fin_denies`/`fin_arab`/`fin_noprop` (לזיכוי) | התווית במסך = `leadStageLabel(l)` |
| `tries` | ניסיונות | ב"אין מענה" | אחרי 5 — הצעה לסגור |
| `stHist[]`, `stAt`, `stageAt`, `wonAt` | היסטוריית סטטוסים | `{from,to,at,by}` | דוחות המרה |
| `resp`, `assignedAt` | אחראי | ברירת מחדל `settings.defaultResp` | משימות ליד (`leadTaskSync`; `settings.leadTaskModes`, `leadNewTask`) |
| `followUp`, `fuManual` | מעקב הבא | YYYY-MM-DD; `fuManual=true` = הוזן ביד (רק אז נכנס למשימות) | תור, "היום שלי" |
| `callback` | ⏰ שיחה חוזרת | `{at, by, on, setAt, mailed}` | חלון קופץ 10/5 דק׳ לפני |
| `calls[]` | שיחות | `{id, at, kind, by}` | מדדים |
| `ctype` | סוג | `LEAD_TYPES`: נכסים / רכב / עסקים (+ `פרטית`) | סיווג, המרה ל-`product` |
| `assets[]` | — | `property`/`car`/`business` | `leadClass`, סיווג |
| `channel`, `marketer`, `platform`, `campaign`, `ad`, `landing` | מקור / משווק / פלטפורמה / קמפיין | `LEAD_CHANNELS` | עלות ליד (`leadCostOf`), זיכויים, דוח לידים |
| `source` | — | `sheet` / `api` / `call` / `platform` / `reMortgage` / … | קובע את הספק (`leadSupOf`) |
| `supplierLeadId`, `supplierStatus`, `supplierStatusAt`, `backfill`, `pfId`, `pfStatus`, `alsoFrom` | מזהה/סיווג אצל הספק | | חיבור API של ספק |
| `value` | שווי משוער | ₪ | |
| `amount` | — | סכום מבוקש מהספק | `leadFacts`, סינון לפני שיחה |
| `note` | הערות מהטבלה | | `noteToStatus` ממפה לסטטוס |
| `log[]` 🔐(קיצור) | יומן והערות | `{at, by, who, text, auto}` | |
| `clientId` 🔐 | — | הכרטיס שנפתח | `stage='won'` |
| `dupOf`, `dupSeen`, `returns[]` | ליד כפול | | זיכוי |
| `creditState` | זיכוי | `CREDIT_ST`: pending/requested/approved/rejected | רק לספק עם זיכויים (`leadHasCredit`) |
| `sign`, `signSnap` | חתימה למתעניין | `sign={feeMode:'pct'\|'fixed', feePct, feeFixed, amount, spouse…}`; `signSnap[envId]` = מה נשלח | בחתימה האחרונה השרת פותח לקוח עם שכ״ט צפוי (`lib/crm/lead-signed.ts`) |
| `verify` | ✅ אימות פרטים | `{purpose, need, …}` | ניתוב: עד 150K → הסכם; איחוד/נכס/מעל 150K → 🔥 לניסים (`vRoute`) |
| `waCat`, `warm`, `waSent` | חימום וואטסאפ | `waCat='hot'` = ענה "כן" → סיווג A | ג'וב `wa_warm` |
| `zoom`, `meetings`, `q`, `answers`, `profile` | השקעות | פגישות זום/פרונטלי, שאלון | ציר השקעות |
| `kaveretId` | — | מזהה בכוורת | ייבוא idempotent |
| `deletedAt` 🔐 | | | |

**סיווג פנימי** (`leadGradeOf(l)` / `leadGrade`): ⭐ ספק "אבינועם" = תמיד A וראשון · A = סכום > 150K + נכס + ≥2 אשראים · B = תקין (בלי הוצל״פ/חזרות) + נכס/רכב + רוצה הלוואה · אחרת C. הקלט: `intakes/<leadId>`.

### 2.3 `intakes` — "הכר את הלקוח" (id = id הליד/הלקוח)
`intakeDoc(cid)`; שדות נערכים דרך `data-ik="<path>"`.

| שדה | תווית | הערות |
|---|---|---|
| `kind` | סוג | `car` / `private` / `business` / (משכנתא — ברירת מחדל) → `productOf(x)` |
| `track` | מסלול | `IK.track`: `nonbank` / `bank` |
| `borrowers[i].{name,idNumber,emp,income,seniority,emps,incomes}` | לווים | `emp` ∈ `IK.emp` |
| `rentIncome`, `pensionIncome`, `allowanceIncome`, `otherIncome` | הכנסות נוספות | |
| `property.{type,value,source,liens,address,isHome}` | הנכס | `type` ∈ `IK.prop` |
| `request.{amount,purpose,years,rate,balloon,balloonMonths}` | הבקשה | `purpose` ∈ `IK.purpose`; `amount` → סינון וסיווג לידים |
| `balMortgage/oblMortgage`, `balLoans/oblLoans`, `balNonbank/oblNonbank`, `balOverdraft` | יתרות / החזרים | "יש הלוואות" (`leadFacts`), DTI |
| `credit.{bdi,execution,restricted,checks,bankruptcy,mortReturns,notes}` | אשראי | סיווג B |
| `car.{maker,value,amount,lien}`, `biz.{on,amount,property,pick:{fund,track}}`, `privProp` | רכב / עסקים / פרטית | |
| `goals.{payment,rateMin,rateMax,conditions}`, `goal`, `story`, `plan`, `redFlags` | מטרות וסיפור | |
| `fee.{type,pct,fixed,advance,payDays,noteAmount}` | שכ״ט | `type` ∈ `IK.feeType` (pct/fixed/open) → `clients.fee/feePct` בחתימה |
| `contact.{phone,email,source,address}` | פרטי קשר | |
| `ai` | ניתוח Claude | נכתב רק מהשרת (תור `aiJobs`), הצעה בלבד |
| `docsSentAt`, `scans[]`, `driveFolder`, `callDays` | | |

### 2.4 `tasks` — משימות
טופס: `formTask(t, preset)`.

| שדה | תווית | ערכים | השפעה |
|---|---|---|---|
| `title` | מה צריך לעשות? | חובה | |
| `resp` | אחראי | מפתח אחראי | מסלולים, "שלי" (`isMyTask`), מייל בשיוך |
| `assigneeId` | — | userId (נגזר מ-resp) | |
| `due`, `time` | יום, שעה | | באיחור / היום |
| `alarm`, `alarmBefore` | ⏰ שעון מעורר, התראה מראש | 0/5/10/30/60 דק׳ | מסך מלא + נודניק 10 דק׳ |
| `priority` | עדיפות | `L.priority`: urgent/high/normal/low | |
| `repeatDays` | חוזרת | 1/7/14/30 | |
| `clientId` / `leadId` | קשור ללקוח | | יומן הלקוח, "משימות פתוחות על התיק" |
| `division` | חברה (כשאין לקוח) | | |
| `notes` | פירוט / הערות | | |
| `status` | — | `open` / `done` (+ `doneAt`, `doneBy`, `doneNote`) | |
| `auto`, `ruleKey`, `procKey` | — | משימה אוטומטית; `procKey = <cid>:<step>` לשלבי ציר; `ruleKey` ייחודי (כלל 18) | נסגרת לבד כשהשלב מתקדם |
| `condOf`, `cond` | — | משימה מהתניית אישור עקרוני | ✓ מסמן את ההתניה |
| `prevId`, `nextId`, `linkKey`, `via` | — | שרשור / מקישור הכנה | |
| `deletedAt` | הסרה | | |

### 2.5 `transactions` — תנועות כספיות 🔐 (השקעות: `reTx`)
טופס: `formTx(t, preset)`. מע״מ: `withVat()` מחשב `vat`, `gross` מ-`net` פעם אחת בכתיבה.

| שדה | תווית | ערכים | השפעה |
|---|---|---|---|
| `nature` | סוג | `L.nature`: `income` (הכנסה), `expense` (הוצאה), `advance` (מקדמה לניסים), `draw` (משיכת שותף) | הכל |
| `date` | תאריך | YYYY-MM-DD | חודש ב-**רווח**/**ניסים** |
| `net` | סכום (₪) | **נטו לפני מע״מ**. הכנסה חיובית, הוצאה שלילית. מקדמה — הקוד סופר `Math.abs` | |
| `vatMode`, `vatRate`, `vat`, `gross` | מע״מ | `excl` (בנוסף), `incl` (כולל — מחולק ב-1+rate לפני השמירה), `exempt` | `gross` = הכסף בפועל (קופות 💼) |
| `clientId` | לקוח | | הכנסה עם לקוח = **הכנסה ברווח לחלוקה**; הוצאה עם לקוח = **ישירה** |
| `caseNo` | — | העסקה של הלקוח | `clientMoney` |
| `counterparty` | ספק / משלם | **שם**, לא מספר (נחסם בטופס) | |
| `category` | קטגוריה | `settings.categories`. "שכר" = מחליף את מסך השכר באותו חודש; קטגוריות `ownersOnlyCats` (הלוואות) = על דן ויונס בלבד; שיווק/לידים/קמפ/SMS/פייסבוק = `isMktTx` | **רווח**, **ניסים** |
| `division` | חטיבה | | |
| `deductible` | הוצאה מוכרת? | true = נכנסת **לרווח לחלוקה**; false = רק לתפעולי | ראו CLAUDE.md "שתי הגדרות רווח" |
| `review` | סטטוס בדיקה | `ok`, `ask_nissim`, `ask_aviv`, `ask_yoni`, `unknown_expense` | בדיקת הוצאות |
| `partner`, `drawMethod`, `invoice` | במשיכת שותף | `DRAW_METHOD`: `invoice` (דמי ניהול שותפים), `other_company`, `payslip`, `debt`; `invoice` ∈ pending/received/no_invoice_needed/… | |
| `wallet` | שולם / התקבל דרך | `''` = בנק/אשראי; `other` (דרך חברה אחרת), `cash` (מזומן), או קופה מ-`settings.wallets` | 💼 יתרות מחוץ לבנק (`walletState`) |
| `paidVia` | (טקסט) | "מזומן", "בכרטיס של ניסים"… | נפילה ל-`walletOf` כשאין `wallet` |
| `description` | תיאור | מספר חשבונית/קבלה — כאן | |
| `confirmed`, `confirmedAt/By` | אישור תקבול | | "תקבולים שלא אושרו" בהחלטות |
| `splitDecided` | — | הכנסה בלי לקוח שהוכרעה ("הר-אל נדל״ן") | לא נכנסת לחלוקה |
| `settleId` | — | מקדמה ששולמה בנקודת התחשבנות | לא נספרת שוב |
| `accrualId` | — | תשלום של התחייבות | לא מנוכה פעמיים |
| `fixedId` | — | תשלום של הוצאה קבועה | מחליף את התבנית החודשית |
| `ownersOnly` | — | true/false כופה "על דן ויונס" | |
| `source` | — | `crm`, ייבוא… | |
| `linkKey`, `via:'link'` | — | נוצר מקישור הכנה | חסימת שמירה כפולה |
| `notDup[]`, `notDupPay`, `dupOf` | — | סימוני כפילות | |
| `deletedAt`, `deletedBy`, `deletedReason` 🔐 | ביטול תנועה | | |

### 2.6 `planned` — צפי (תקבול/תשלום מתוכנן) 🔐(מחיקה) · השקעות: `rePlanned`
`formPlanned()`, `formPlannedEdit(p)`, ומ-`formNissim` (כרטיס של ניסים).

| שדה | משמעות |
|---|---|
| `direction` | `out` (תשלום) / `in` (תקבול) |
| `kind` | `PLAN_KIND`: `advance` (מקדמה לניסים שעוד לא חויבה), `card` (חיוב כרטיס), `loan`, `debt`, `clearing`, `other` |
| `date`, `amount`, `label` | תאריך חיוב, סכום ברוטו לבנק, מה זה |
| `spentAt`, `txId`, `prevAmount` | מתי הוצא בפועל / התנועה הקשורה / סכום קודם |
| השפעה | **תזרים**. `kind:'advance'` שכבר נרשם כתנועה = כפילות ב"החלטות" |

### 2.7 `expenses` — הוצאות קבועות 🔐 · השקעות: `reExpenses`
`formExpense(e)`: `name`, `amount` (כמו שיוצא מהבנק), `frequency` (`monthly`/`quarterly`/`yearly`), `day`, `payBy` (`bank`/`card` — יום חיוב `settings.cardDay`, ברירת מחדל 15), `division`, `category`, `net` (נטו לרווח; ריק = כמו הסכום), `from` (נכנס לרווח מחודש), `approved` (אישור ניסים), `active`, `until`.
**השפעה**: בהשקעות — נכנסות לרווח החודשי כתבנית עד שנרשם תשלום בפועל. בפתרונות — מ-`settings.fixedAccrueFrom` קבועה שהגיע מועדה בלי תשלום נוכית כהתחייבות בהתחשבנות עם ניסים (`fixedDue`).

### 2.8 `private` — פרייבט (דן) 🔐(מחיקה)
`client-<cid>` (עמלת גוף: rate/base/vat/terms/eventDate/due/received), `notes`, `osh-<cid>`, `eodFin`.

### 2.9 `payroll` — שכר 🔐(מחיקה)
מסמך לחודש ולעובד: id = `<YYYY-MM>__<empKey>`; `month`, `emp`, קלט החודש (שעות, ימים, `extra`, `bonuses[]`, `noFloor`), `approved` (מקפיא), `employerAmt`/`employerFix`. העובדים וההסכמים — ב-`settings.payroll.employees[]` (`key`, `active`, `division`, רכיבים, `floor`, `employerPct`, `attKey`). חישוב: `payCalc(e, doc)` → `{rows,total,explain}`.
**השפעה**: **רווח** (פתרונות: נכנס ל-`fixed` אלא אם נרשמה תנועה בקטגוריה "שכר" באותו חודש). ב**ניסים** שכר ממסך השכר לא נוכה אלא אם `settings.nissimPayScreen === true`.

### 2.10 `attendance` — נוכחות
id = `<key>_<date>`; `key`, `label`, `date`, `div`, `in:{at,pos,place}`, `out`, `lastActive`, `gaps[]`, `notified[]`, תיקון (`attfix`). הגדרות: `settings.office` (מיקום), `settings.officeDevices`. ג'וב `attendance_watch`. משמש לשכר (שעות מהשעון).

### 2.11 `days` — סגירת יום
id = `<userId>__<date>`: `answers`, `openedAt`, `closedAt`, `emailed`.

### 2.12 `team` — הצוות
`userId`, `role`, `resp` (מסלול בלוח), `label` (שם בדוחות), `email` (להתראות). בכרטיס "הצוות" בהגדרות.

### 2.13 `contacts` — אנשי קשר
`name`, `org`, `cat` (`CONTACT_CATS`: bank, fund, lawyer, appraiser, cpa, developer, credit, insurance, leads, gov, client, team, other), `phone`, `emails[]`. איש קשר בקטגוריית גופי מימון שכותב בוואטסאפ = לא נפתח לו ליד, ההודעה הולכת ל"עדכון מגוף".

### 2.14 `lenders` — גופי מימון / יזמים
`formLender`: `name`, `type` (`L.lenderType`: bank/fund/private/insurer/other), `contact`, `phone`, `email` (מייל להגשה), `notes`. יזם (השקעות, `formDev`): `kind:'developer'`, `commission`, `terms`, `projects`. id = `l-<slug>`.

### 2.15 `campaigns` — קמפיינים
`name`, `platform`, `marketer`, `spend`, `startDate`, `endDate`, `division`, `leadCampaigns[]` (שמות הקמפיין כפי שמגיעים בלידים), `monthly{YYYY-MM: ₪}` (גובר על הממוצע), `leadsCount`, `cpl`, `cplAuto`, `cplNote`.

### 2.16 `leadBills` — חשבון לידים (תשלומים לספק) 🔐(מחיקה)
`supplier`, `division`, `month`, `amount`, `date`, `note`, `pkgId`. התנאים: `settings.leadTerms` (מחיר לליד לפי חודש), `settings.leadPackages` (חבילות N×מחיר, מקדמה/יתרה), `settings.leadMonthly` (חבילה חודשית `{from, fee, vat, min, max, division}`).

### 2.17 `valuations` — הערכת שווי
`refId`/`clientId`, `s` (פרטי הנכס), `deals[]`, `listings[]`, `developers[]`, `factors[]`, `result{value,low,high,confidence,…}`, `asOf`.

### 2.18 `approvals` — ממתין לאישור
- `kind:'delete'` — בקשת מחיקה ממי שלא מורשה (`requestDelete(coll,id,label,div)`): `coll`, `docId`, `label`, `division`, `reason`, `by`, `byResp`, `status:'pending'`.
- `kind:'submission'` — אישור מסמכים להגשה (תיקיית ביקורת בדרייב, `to[]`, `files[]`, `subj`, `body`, `sentAt`, `approvedFolderId`).

### 2.19 `files` — מצב תיק (id = clientId)
`needsDan` ("לאישור דן"), `status` (`L.fileStatus`), `detail`, `danAskedAt/By`, `danDoneAt`.

### 2.20 `tickets` — פניות שירות
`subject`, `clientId`, `ownerId`, `status` (`L.ticket`: open/in_progress/waiting/closed), `priority`, `description`, `closedAt`.

### 2.21 `links` — מערכות החברה
`title`, `url`, `category`.

### 2.22 וואטסאפ: `waChats`, `waMsgs`, `waJourneyQ`, `waApprove`, `waEvents`
- `waChats/<phone>`: `phone`, `name`, `clientId`, `leadId`, `party` (גוף), `staff`, `lastAt`, `lastText`, `lastDir`, `lastInAt`, `unread`, `readAt/By`, `assignedBy/At`.
- `waMsgs/<id>` (**שרת בלבד**): `wamid`, `dir` (in/out), `phone`, `name`, `type`, `text`, `media`, `at`, `clientId`, `leadId`, `staff`, `doc{state: saved/pending/inbox/error, name, url}`.
- `waJourneyQ`: הודעות "מסע לקוח" להצעה — `status` (pending/sent/skipped), `text`, `sentAt/By`.
- `waApprove` (**שרת בלבד**): הודעות אוטומטיות ללקוח שממתינות לאישור (`settings.waApproval`).
- `waEvents`, `waPending`, `waBot`: שרת בלבד, לא נטענים לדף.

### 2.23 `outbox` — כל מה שיוצא (כלל 16)
`kind`, `to[]`, `subject`, `ref`, `status` (sent/failed/skipped), `error`, `code`. נכתב ע"י `sendMail()`. מוצג ב"דוחות › יוצא".

### 2.24 אחרים
`stmts` (דפי בנק/אשראי שהועלו: `kind`, `rows[]`, `status` → `verified`), `runs` (רישום ריצות: `leadsync-*`, `drive`, `nis-week-<date>`), `devRequests` (בקשות פיתוח מהכפתור למעלה: `text`, `screen`, `status` new/approved/rejected, `question`, `answers[]`), `calls` (שיחות מהמרכזייה — שרת), `aiJobs` (תור ניתוחי Claude — שרת), `kaveretPool` (מאגר כוורת — `rows[]`, השקעות), שרת בלבד: `aiJobFiles`, `aiQueue`, `aiSpend`, `loginCodes`, `vcEvents`, `leadApis` (`lib/crm/ai-queue.ts → SERVER_ONLY`).

---

## 3. תהליכים מרכזיים

### 3.1 ליד → לקוח
1. ליד נכנס (`leads`, `stage:'new'`) → משימה לאחראי (`leadTaskSync`, לפי `settings.leadTaskModes`).
2. עבודה: סטטוסים (`leadPatch`), "אין מענה" מעלה `tries` ומקבע מעקב מחר, "לחזור מאוחר יותר" = ⏰ בעוד שעה.
3. שלוש דרכים להפוך ללקוח:
   - **"הכר את הלקוח" → "חתם — העבר לתפעול"** (`intakeSign`): `clients/<אותו id>` עם `stage:'signed_collecting_docs'`, `resp:'hadas'`, שכ״ט מ-`intakes.fee`, צ׳קליסט מסמכים, `nextAction` "איסוף מסמכים"; הליד → `stage:'won'`, `clientId`; `procFromSale` פותח משימות; `wiseAutoClient`.
   - **כפתור "חתם — פתח לקוח"** בכרטיס הליד (`data-convert`): לקוח חדש (`uid()`), `stage:'prospect'`, `product` לפי `ctype`, `fee = l.value`.
   - **חתימה דיגיטלית על הסכם** (שליחה מהליד): בחתימה האחרונה השרת (`lib/crm/lead-signed.ts`) פותח כרטיס עם שכ״ט צפוי מ-`signSnap` ו-`convertPending:true`; הדף (`signedConvertSweep`) משלים: ציר קצר → `procEnter('submit')`, אחרת `procFromSale`.
4. "🔥 ליד רותח" (אימות פרטים): עובר לניסים + משימה להיום + וואטסאפ.

### 3.2 ציר התיק (`proc`) — ארוך מול קצר
סוג: `procType(c)` = `c.proc.type` → לפי `product` (`PROC_OF_PRODUCT`) → לפי `ctype` → `mortgage`. השלבים: `PROC[type].steps` = `[מפתח, שם, אחראי ברירת מחדל, stage במערכת]`. אחראי בפועל: `procOwner(c, key)` (`settings.procOwners[type][key]`).

- **משכנתא** (`mortgage`): sale → docs → docsReview → analysis → prep → submitTech → submitApprove → submit → tracking → conds → appraisal → insurance → securities → execution → tranches → done.
- **קצר** (`car`, `private` — `SHORT_PROC`; `isShortCase(c)`): open → sign → submit (העברה לגורם המממן) → decision (אושר/לא אושר) → fundSign (חתימה בקרן) → execution → collect (גבייה וסיום) → done. שמות השלבים ב-UI מ-`SHORT_STAGE_LBL`. בהלוואה פרטית אין כפתור "הכר את הלקוח".
- **עסקים** (`business`): docs → plan → submit → analyst → analysisCall → principle → sign → execution → done (או צעדי הקרן מ-`BIZ_FUNDS`).
- **השקעות**: לא `proc` אלא `re.step` (`RE_STEPS`: zoom → frontal → exclusive → … → closed).

מעבר שלב: `procAdvance(c, to)` — רושם `proc.hist`, מעדכן `stage`, סוגר משימות `procKey` של השלב הקודם, ופותח משימה לשלב הבא (`procEnter` → `procTask`). אחרי שלב התוכנית — משימה לדן "צפי סגירה" (`closeEta`). שינוי ידני של `cStage` בכרטיס: כותב `stage` ומאפס `proc.step` (הציר יחושב מה-stage דרך `STAGE_TO_STEP`). `cStatus = won` → `stage = completed`.

### 3.3 רישום כסף
- **הכנסה** (תקבול מלקוח): `formTx` עם `nature:'income'`, `clientId`, סכום **נטו**, `vatMode` (בדרך כלל `excl`). מהכרטיס: `payIn`. נכנס ל"נגבה", לרווח לחלוקה בחודש התקבול, ולחלוקה עם ניסים (חלקו לפי `nisPct(month)`).
- **הוצאה**: `formTx` `nature:'expense'`. עם `clientId` = ישירה; בלי = קבועה/תפעולית; `deductible:false` = רק לתפעולי. הוצאה קבועה חוזרת → `formExpense` (`expenses`).
- **מקדמה / חיוב פרטי לניסים**: "כספים ← התחשבנות ← + רישום מול ניסים" (`formNissim`):
  - `kind:'private'` + שולם בכרטיס של ניסים → `planned` `kind:'advance'` בתאריך החיוב (`nissimChargeDay`, `settings.nissimCardDay`) — "מקדמות שעוד לא חויבו".
  - `kind:'private'` אחר → `transactions` `nature:'advance'`, `counterparty:'ניסים'`, `paidVia` (`NIS_PAY`: nissimCard / danCard / bank / cash), בלי מע״מ.
  - `kind:'business'` → `transactions` `nature:'expense'` `deductible:true` (+ `planned kind:'card'` אם בכרטיס).
- **משיכת שותף** (`draw`): לשותפי השקעות/דן. **משיכה שרשומה על ניסים לא יורדת מחלקו** — יש "הפוך למקדמה" בהחלטות.
- **💼 קופות מחוץ לבנק**: `settings.wallets[] = {id, name, opening:{amount,date,at,by,prev}, moves[]}`; ברירת מחדל `other` (דרך חברה אחרת) ו-`cash`. כל תנועה עם `wallet=<id>` (או `paidVia` מזומן / `drawMethod:'other_company'`) אחרי תאריך היתרה מזיזה את היתרה (ברוטו). "+ תשלום מכאן" = `formTx(null, {wallet})`.
- **התחשבנות עם ניסים**:
  - חודשי: `nissimCard()` — לכל חודש: רווח לחלוקה − התחייבויות (`settings.accruals`) ± שריון (`settings.finReserve`) → חלק ניסים לפי `nisPct` (`settings.finSplit`, ברירת מחדל מ-12/2026 שליש; לפני — `settings.nissimPct`) ולפי `settings.lossSharing` (`shared` / `harel_absorbs` / `dan_first`); פחות מקדמות (`nature:'advance'`). הוצאות בקטגוריות `ownersOnlyCats` לא יורדות מחלקו.
  - 📍 נקודות (`settings.nisPoints[]`): `nisSince(from,to,opening)` מאז הנקודה האחרונה; "סגור נקודה" שומר `{upTo, closing, carry, squared, at…}` ורושם את התשלום כמקדמה עם `settleId`. "ישרנו קו" = `squared`.
- **מע״מ**: `settings.vatRate` (ברירת מחדל 0.18). נשמר בכל תנועה (`vatRate`, `vat`, `gross`) — לא מחושב מחדש.

### 3.4 קישור הכנה `#do=` (`doLinkParse` / `doLinkDrawer`)
Claude מכין רשומות; דן פותח את הקישור, רואה מגירה ממולאת, מתקן ולוחץ "שמור". **שום דבר לא נשמר בלי הלחיצה, ורק דן (`S.isDan`) יכול לשמור.** קישור שכבר נשמר (לפי `linkKey` — גיבוב של המחרוזת) לא נשמר שוב. עובד גם כשהמערכת כבר פתוחה (`hashchange`).

פורמט: `#do=` + base64url של JSON `{"a":[...]}` (UTF-8, עד 20 פריטים; ריפוד `=` לא חובה).

| `t` | מה נוצר | שדות בפריט | מה נכתב |
|---|---|---|---|
| `adv` | מקדמה / חיוב פרטי לניסים | `date`, `amount`, `desc`, `via` (אופציונלי, "שולם ב") | `transactions`: `nature:'advance'`, `counterparty:'ניסים'`, `net=gross=amount`, `description=desc`, `paidVia=via` |
| `exp` | הוצאה | `date`, `amount`, `desc` | `transactions`: `nature:'expense'`, `division:'finance'`, **`counterparty=desc`**, `net=-amount` **לפני מע״מ** (`vatMode:'excl'` — המע״מ נוסף מעל), `deductible:true`, בלי קטגוריה ובלי לקוח |
| `task` | משימה | `title`, `due`, `resp` (מפתח, ברירת מחדל `dan`), `notes` | `tasks`: `status:'open'`, `division:'finance'`, `via:'link'` |
| `del` | מחיקת כפילות | `id` (התנועה למחוק), `of` (המקור שנשאר) | `transactions/<id>`: `deletedAt`, `dupOf` — עובר דרך קוד האישור |

הכנה (Node):
```bash
node -e 'const p={a:[{t:"adv",date:"2026-12-01",amount:500,desc:"דלק",via:"מזומן"},{t:"task",title:"לבקש חשבונית",due:"2026-12-03",resp:"dan"}]};console.log("#do="+Buffer.from(JSON.stringify(p)).toString("base64url"))'
```
לכתובת המערכת מוסיפים את המחרוזת: `https://<המערכת>/crm#do=...`. הוצאה עם מע״מ כולל — לחלק ב-1.18 לפני ההכנה, או להשאיר לדן לתקן במגירה (אין `vatMode` בפריט). לקטגוריה / לקוח / מקדמה בכרטיס של ניסים — אין שדה בקישור; לעשות דרך הטופס.

### 3.5 קוד אישור (השומר) — מה דורש קוד
מקור האמת: `lib/rules/change-guard.ts` (`guardChange`), נאכף בשרת ב-`lib/crm/store.ts` / `app/api/crm/write/route.ts` רק כש-`guardEnabled()` (משתנה `CRM_GUARD_HASH`). בדף: `window.__crmApprove` מציג חלון קוד; אישור תקף 3 דק׳ (`APPROVE_TTL_MS`); 5 ניסיונות שגויים = נעילה 15 דק׳. `CRM_GUARD_DRYRUN=1` — רק רושם.

| אוסף | בלי קוד | דורש קוד |
|---|---|---|
| כל אוסף מוגן | מסמך חדש, שדה חדש / שהיה ריק, עוד פריט ברשימה, שחזור | מחיקה (`deletedAt` / delete) |
| `clients`, `leads` | שלב, סטטוס, אחראי, תגיות, הערות, תאריכים… | החלפה/מחיקה של: `name`, `phone`, `phone2`, `email`, `idNumber`, `address`, `spouseName`, `spouseId`, `fee`, `feePct`, `baseAmount`, `amount`, `expectedFee`, `division`, `clientId` · רשימה שהתקצרה: `submissions`, `installments`, `payments`, `files`, `docs`, `scans`, `log`, `calls`, `emails`, `conds` |
| `transactions`, `reTx`, `expenses`, `reExpenses` | שדות תהליך בלבד (`FIN_FREE`): confirmed*, invoice*, received*, settleId, splitDecided*, linkKey, matched*, bankMatch, notes/note, receipt*, files, log, paidTxId, accrualId… | **כל** שינוי בערך קיים אחר (סכום, תאריך, סוג, לקוח, חברה, קטגוריה, ספק, תיאור, מוכר…) |
| `planned`, `rePlanned`, `private`, `payroll`, `leadBills` | כל עריכה | רק מחיקה |
| כל השאר (`tasks`, `intakes`, `settings`…) | הכל | — |

בנוסף בשרת: `protectDoc` — כתיבה מעותק ישן של הדף לא מוחקת יומן / שדות שקיימים בשרת.

### 3.6 הגדרות — `S.settings.*` (המסמך `settings/main`)
**כספים והתחשבנות**
| מפתח | מה קובע |
|---|---|
| `vatRate` | שיעור מע״מ (0.18) |
| `openingBalance {amount,date}`, `creditLine` | יתרה בבנק ומסגרת — תזרים, לוח בקרה |
| `wallets[]` | 💼 קופות מחוץ לבנק |
| `nissimPct` | חלק ניסים עד 11/2026 (0.5 וכו') |
| `finSplit[] {from, nissimPct, exclude[], note}` | חלוקת הר-אל פתרונות מחודש X (ברירת מחדל `FIN_SPLIT_DEFAULT`) |
| `finSplitByCash` | true = האחוז לפי חודש הכניסה בלבד (בלי שקלול תיקים ישנים/חדשים) |
| `lossSharing` | `shared` / `harel_absorbs` / `dan_first` |
| `ownersOnlyCats[]` | קטגוריות הוצאה שעל דן ויונס בלבד |
| `nisPoints[]` | 📍 נקודות התחשבנות עם ניסים |
| `accruals {items[], recur[]}` | התחייבויות שעוד לא שולמו (נוכות לפני החלוקה) |
| `fixedAccrueFrom` | מאיזה חודש קבועה שלא שולמה נוכית כהתחייבות |
| `finReserve {YYYY-MM: ₪}`, `reReserve` | שריון לחודש הבא (פתרונות / השקעות) |
| `nissimPayScreen` | true = שכר ממסך השכר נוכה מהחשבון עם ניסים |
| `nissimCardDay`, `cardDay`, `cardBalance` | יום חיוב כרטיס ניסים / כרטיס החברה / יתרות כרטיס |
| `partnersRE[]`, `partnersFin[]` | שותפים לחלוקת השקעות / למשיכות |
| `targets {monthly}`, `budget`, `marketingBudgetDiv`, `monthOpen`, `expenseCheck` | יעדים, תקציב, בדיקת הוצאות |
| `decisions {key: {at,by}}` | ✓ "הוחלט" ב"ההחלטות שלי" |
| `categories[]` | קטגוריות להצעה בטופס תנועה |

**לידים ושיווק**
| מפתח | מה קובע |
|---|---|
| `statusSets {div: [{key,label,base,alias,hide}]}` | סטטוסי הלידים לכל חברה |
| `defaultResp` | אחראי ברירת מחדל לליד חדש |
| `leadNewTask`, `leadTaskModes {resp: 'auto'\|'reminders'}` | אם ליד חדש פותח משימה |
| `leadSheets[]` | טבלאות לידים לסנכרון (גוגל שיטס) |
| `suppliers[]`, `leadTerms {ספק: [...]}`, `leadPackages[]`, `leadMonthly {ספק: [...]}` | ספקי לידים ותנאי התשלום |
| `sources[]`, `platforms[]`, `tags[]` | רשימות הצעה |
| `callScripts {div}`, `verifyScript` | תסריט שיחה / אימות פרטים |
| `savedViews[]`, `dashboards[]` | תצוגות ודשבורדים שמורים |
| `competitors[]`, `mktReview`, `metaSync`, `ldrAuto`, `ldrSent` | מתחרים, סקירה, Meta, דוח לידים אוטומטי |
| `sheetColorMap` | צבע שורה בטבלה → סטטוס |

**וואטסאפ** (השרת קורא את אותם מפתחות)
| מפתח | מה קובע |
|---|---|
| `waApproval` | (ברירת מחדל דלוק) הודעה אוטומטית ללקוח — רק באישור |
| `waApprovers[]` | מי עוד יכול לאשר |
| `waQuiet` | שעות שקט ללקוחות (20:30–08:00) — נקרא בשרת |
| `waBot`, `warm`, `waNa`, `waFu` | בוט, רצף חימום, "אין מענה", פולו אפ (`{on, …}`) |
| `waOffice`, `waEod` | וואטסאפ כמנהל המשרד / סיכום סוף יום |
| `waJourney`, `waQuick[]`, `waOwnerOff` | מסע לקוח, נוסחים קבועים, כיבוי עותקים לדן |
| `notifyPhones`, `notifyEmails` | למי נשלחים סיכומים |

**צוות, כניסה ותפעול**
| מפתח | מה קובע |
|---|---|
| `users[] {username,label,role,resp,perms,divs,phone,email,manager,leadSup,leadMax}` | משתמשים, הרשאות (`AREAS`), מנהל לנוכחות; `leadSup`/`leadMax` = מוקדן שרואה רק לידי ספק מסוים / עד סכום |
| `lock {hash}`, `loginEmail` | סיסמה ראשית |
| `ownerId`, `ownerEmail`, `ownerPhone`, `ownerExt`, `teamEmails`, `dayCopyToOwner` | בעל המשרד, עותקים |
| `procOwners {type: {step: resp}}` | אחראי לכל שלב בציר |
| `payroll {employees[], payDay}` | עובדים והסכמי שכר |
| `office`, `officeDevices[]` | נוכחות — מיקום משרד ומכשירים |
| `commRules[]`, `commPaid` | עמלות צוות |
| `appraisers[]`, `apprTemplate`, `apprBoth` | שמאים וההודעה אליהם |
| `signLibrary[]`, `signTemplates`, `signQuick[]`, `signFixed`, `signTplReview`, `advisor` | נוסחים וטפסים לחתימה, פרטי היועץ |
| `driveRoots[]`, `driveFolderId`, `scanFolderId`, `nisWeekFolderId`, `backupEmails[]` | דרייב וגיבוי |
| `wiseAuto` | שליחה אוטומטית של לקוח שחתם ל-WISE |
| `planReq`, `planChatUrl` | דרישות לתוכנית / קישור לשיחה |
| `reCfg`, `reLawyer`, `reZoomTarget`, `reIncludeFin` | הגדרות השקעות |
| `investMoved`, `investUrl`, `investSplit` | הפרדת "הר-אל השקעות" למערכת נפרדת (docs/INVEST.md) |

---

## 4. שליף — בקשות נפוצות

| בקשה | ב-UI | בקוד / בקישור |
|---|---|---|
| **לרשום משיכה פרטית / מקדמה לניסים** | כספים ← התחשבנות ← "+ רישום מול ניסים" ← פרטי ← איך שולם | `formNissim`. או `#do=` עם `{t:"adv", date, amount, desc, via}` |
| **מקדמה ששולמה בכרטיס של ניסים (עוד לא חויבה)** | אותו טופס, "בכרטיס האשראי של ניסים" | נכתב ל-`planned` `kind:'advance'` — לא לתנועות |
| **להוסיף הוצאה** | "+ תנועה" (הוספה מהירה / כספים ← תנועות) ← סוג הוצאה | `formTx`. ישירה ללקוח — לבחור לקוח. קישור: `{t:"exp", date, amount(נטו), desc(=ספק)}` |
| **הוצאה קבועה חודשית** | כספים ← הוצאות ← "+ הוצאה קבועה" | `formExpense` → `expenses` |
| **תקבול מלקוח** | כרטיס הלקוח ← תקבול, או "+ תנועה" ← הכנסה + לקוח | `formTx` `nature:'income'`, `clientId` |
| **התחייבות שעוד לא שולמה** | כספים ← הוצאות / התחשבנות ← "+ התחייבות" | `settings.accruals` (`accDrawer`) |
| **משימה למישהו** | "+ משימה" ← אחראי ← יום / שעה / ⏰ | `formTask`. קישור: `{t:"task", title, due, resp, notes}` |
| **לסמן שלב בתיק** | כרטיס הלקוח ← ציר התהליך ← "הבא" (מומלץ — פותח משימות) או select "שלב" | `procAdvance(c, key)` / `cStage` |
| **לסגור תיק** | סטטוס ← "נסגר בהצלחה" (→ שלב הושלמה); יתרה קטנה — "סגור עם פער" | `cStatus=won`, `settledAt` |
| **למדף** | סטטוס ← מדף + סיבה | `status:'hold'`, `holdReason` |
| **לשנות שכ״ט / טלפון / שם** | כרטיס ← עריכה | `formClient` — **דורש קוד אישור** |
| **למצוא כרטיס לקוח** | לקוחות ← חיפוש (שם/טלפון/תגית). לא נמצא — לנקות "הסתר בביצוע" ולבחור סטטוס "כל הסטטוסים" | `vClientsInner`, `S.f.clientQ`. בקוד: `[...S.clients.values()].filter(c => /…/.test(c.name))` |
| **למצוא ליד** | לידים ← תור ← חיפוש; קישור ישיר `#lead:<id>` | `vLeadsList`, `S.f.leadQ` |
| **ליד חתם** | כרטיס הליד ← "הכר את הלקוח" ← "חתם — העבר לתפעול", או "חתם — פתח לקוח" | `intakeSign` / `data-convert` |
| **למחוק תנועה כפולה** | עריכת התנועה ← "ביטול תנועה", או "ההחלטות שלי" ← "מחק את ההזנה החוזרת" | קישור: `{t:"del", id, of}` (קוד אישור) |
| **הגשה לגוף** | כרטיס ← "+ הגשה" (גוף, סטטוס, סכום, מנהל תיק) | `formSub` → `clients.submissions[]` |
| **פרטי שותף בהגדרות / אחוז ניסים** | הגדרות ← התחשבנות פנימית | `settings.nissimPct`, `lossSharing`, `ownersOnlyCats`, `finSplit` |
| **משתמש חדש** | הגדרות ← משתמשים, או קישור `#newuser:u|שם|מייל|נייד` | `settings.users` |

### "למה המסך מציג X" — איפה לבדוק
- **"פתוח לגביה" בכרטיס** → `clientMoney(c)`: `fee` − הכנסות עם אותו `caseNo` − `paidBefore`; 0 אם הסטטוס lost/cancelled/rejected; עובר ל"מדף" אם `hold`; נמחל אם `won`+`settledAt`.
- **רווח לחלוקה בחודש** → `pnl('finance')`: הכנסות **עם** `clientId` − הוצאות `deductible` בלי לקוח − ישירות (בחודש התשלום) − שכר ממסך השכר (אם אין תנועת "שכר").
- **רווח תפעולי** → כל ההכנסות + כל ההוצאות (`operational`).
- **כמה מגיע לניסים** → `nissimCard()` (לפי חודש) או `nisPointNow()` (מאז הנקודה); מקדמות = `nature:'advance'` (בלי `settleId` בנקודות).
- **תזרים / צפי** → `forecastItems(days)`: `planned`, `expectedPayDate`+`payConf`, פעימות, קבועות.
- **סטטוס ליד מוזר** → `l.sub` מול `stageDefs(div)`; `leadStageLabel(l)`; ספק בלי זיכויים מציג "פסול" במקום "לזיכוי" (`crLbl`).
- **סיווג A/B/C** → `leadGradeOf(l)` (title של השבב מציג את הסיבות).
- **מה השתנה ומתי** → יומן השרת: הגדרות ← `auditCard` / `finGapsCard`; `/api/crm/audit`, `/api/crm/fin-gaps`.

---

## 5. שרת — נקודות כניסה שכדאי להכיר

| נתיב | תפקיד |
|---|---|
| `/api/crm/sync` | משיכת שינויים (הדף מושך כל ~3 שנ׳; הדס לא מקבלת שיחות פנימיות עם כספים) |
| `/api/crm/write` | כל כתיבה; קוד אישור בכותרת `x-crm-approve-code` / `x-crm-approve-token` |
| `/api/crm/inbound/leads` | API לקליטת לידים מספקים (docs/LEADS_API.md) |
| `/api/crm/whatsapp` | webhook + שליחה + `eodTick` |
| `/api/crm/sample` | תור ניתוחי Claude (`lib/crm/ai-queue.ts`) |
| `/api/crm/audit`, `/api/crm/fin-gaps` | יומן שינויים, "מה היה בתאריך ואיננו" |
| `/api/crm/backup` | גיבוי (JSON מכווץ) |
| `lib/jobs/*` + `scripts/jobs.mjs <name>` | ג'ובים (רשימה מלאה ב-CLAUDE.md). רלוונטיים ל-CRM: `wa_warm`, `wa_sync`, `wa_office`, `wa_eod`, `doc_review`, `mail_clients`, `attendance_watch`, `rami_leads`, `data_scan`/`data_repair`, `sync_selftest`, `db_backup` |

## 6. מלכודות שכדאי לזכור
1. **`net` תמיד נטו לפני מע״מ**; הכסף בפועל = `gross`. הוצאה = `net` שלילי.
2. **הכנסה בלי `clientId` לא נכנסת לרווח לחלוקה** (רק לתפעולי) — מופיעה ב"ההחלטות שלי".
3. **משיכה (`draw`) ≠ מקדמה (`advance`)** — רק מקדמה יורדת מחלקו של ניסים.
4. **ליד ולקוח מ"הכר את הלקוח" חולקים id**; `intakes/<id>` משותף לשניהם.
5. **שינוי `cStage` ידני לא פותח משימות** — `procAdvance` כן.
6. **`fee` נטו; `feePct` כשבר** (0.02), בטופס מוצג כאחוז.
7. **אין מחיקה פיזית**; "נעלם" = `deletedAt`, `status`, `hideTail`, `mergedInto`, או `caseNo` אחר.
8. **השקעות** נשמרות ב-`reTx`/`reExpenses`/`rePlanned` (רק דן קורא) ומוצגות ממוזגות.
9. **קישור `#do=` נשמר רק אצל דן, פעם אחת**, ו-`exp` נרשם כנטו + מע״מ מעליו.
10. **אחרי שינוי קוד בדף** — להריץ את `scripts/e2e-*.mjs` של אותו נושא (הרשימה ב-CLAUDE.md), ולשמור על כללי הנתונים (soft delete, `NUMERIC`, `outbox`).
