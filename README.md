# Gari Go

سوق إلكتروني متعدد المتاجر لمصر: أربعة مواقع (عميل، تاجر، إدارة، مندوب)، وخدمة واحدة
مركزية، وقاعدة بيانات PostgreSQL واحدة. تطبيقات الموبايل مكتوبة ولم تُبنَ بعد.

هذا الملف مكتوب ليكون دليل التشغيل الكامل: من نسخة نظيفة على جهازك إلى النظام يعمل،
ثم كيف تشغّل الاختبارات، ثم كيف تستعيد نسخة قديمة.
كل خطوة فيها أمر واحد فقط، ومكتوب بعدها ما يجب أن تراه.

---

## أولًا: ما تحتاجه على الجهاز

| البرنامج | الإصدار | من أين |
| --- | --- | --- |
| Node.js | 20.11 أو أحدث (جرّبناه على 22) | nodejs.org — نزّل نسخة LTS |
| pnpm | 9.12 | بعد تثبيت Node، من الطرفية: `npm install -g pnpm@9.12.0` |
| Docker Desktop | أي إصدار حديث | docker.com — يشغّل قاعدة البيانات بدل تثبيتها يدويًا |
| git | أي إصدار حديث | git-scm.com |

للتأكد أن كل شيء جاهز، افتح الطرفية ونفّذ:

```bash
node -v && pnpm -v && docker -v && git -v
```

المتوقع: أربعة أسطر، أولها يبدأ بـ `v20` أو أعلى، والثاني `9.12`.

---

## ثانيًا: تشغيل النظام خطوة بخطوة

### 1. نزّل الكود

الكود يوصلك بإحدى طريقتين، وكلتاهما تعطي نفس المشروع:

**أ) من الملف المضغوط** (الأسهل، ولا يحتاج git):

```bash
unzip gari-go-phase6.zip
cd gari-go
```

**ب) من ملف git bundle** (يحفظ كل الـ commits كما هي):

```bash
git clone gari-go-phase6.bundle Gari-Go
cd Gari-Go
```

> ملاحظة: المستودع على GitHub لا يحمل إلا المرحلة الأولى، لأن رفع بقية المراحل
> ينتظر صلاحية الرفع على المستودع. الملف المضغوط وملف الـ bundle هما النسخة الكاملة
> حتى الآن.

المتوقع: مجلد اسمه `gari-go` (من الملف المضغوط) أو `Gari-Go` (من الـ bundle).

### 2. ثبّت حزم المشروع

```bash
pnpm install
```

المتوقع في آخر السطور: `Done` و`Progress resolved`. قد يأخذ دقيقتين أول مرة.

### 3. أنشئ ملف الإعدادات

```bash
cp .env.example .env
```

ثم انسخه لمكان قاعدة البيانات أيضًا، لأن أوامر قاعدة البيانات تقرأ ملفها من هناك:

```bash
cp .env packages/db/.env
```

المتوقع: لا رسالة. الملفان يحتويان كلمات سر تطوير محلية فقط، ولا يوجد فيهما أي مفتاح حقيقي.

### 4. شغّل قاعدة البيانات

```bash
docker compose -f infra/docker-compose.yml up -d
```

المتوقع: سطر ينتهي بـ `Started` أو `Running`.

للتأكد:

```bash
docker ps --filter name=gari-go-postgres
```

المتوقع: سطر فيه `gari-go-postgres` وحالته `Up`.

### 5. أنشئ الجداول

```bash
pnpm --filter @gari-go/db exec prisma migrate deploy
```

المتوقع في آخر سطر: `All migrations have been applied.` وعددها 12.

### 6. أدخل البيانات الأولية

```bash
pnpm db:seed
```

المتوقع في آخر سطر: `seed complete`.
هذه الخطوة تنشئ 27 محافظة، ومتجرين تجريبيين، وثلاثة طلبات تجريبية، وحسابات الدخول التجريبية.
لا تُدخل أي نسبة عمولة أو ضريبة: كل النسب تُدخل من لوحة الإدارة.

### 7. ابنِ المشروع

```bash
pnpm build
```

المتوقع: ينتهي بدون كلمة `error`. قد يستغرق دقيقتين.

### 8. شغّل الخدمة المركزية

```bash
pnpm api:start
```

المتوقع: سطر مثل `Gari Go API listening on http://localhost:4000/api/v1`.
اترك هذه النافذة مفتوحة.

للتأكد من أن الخدمة وقاعدة البيانات تعملان، افتح نافذة طرفية ثانية:

```bash
curl http://localhost:4000/api/v1/health
```

المتوقع:

```json
{"status":"ok","service":"gari-go-api","database":"up","governorates":27,...}
```

إذا ظهر `"database":"up"` فقاعدة البيانات موصولة.

### 9. شغّل المواقع الأربعة

نافذة ثالثة (موقع العميل):

```bash
pnpm web:customer
```

نافذة رابعة (لوحة التاجر):

```bash
pnpm web:merchant
```

نافذة خامسة (لوحة الإدارة):

```bash
pnpm web:admin
```

نافذة سادسة (شاشة المندوب):

```bash
pnpm web:driver
```

المتوقع في كل نافذة: `Ready` ثم العنوان الذي يعمل عليه.

### 10. افتح النظام

| الرابط | ما هو |
| --- | --- |
| http://localhost:3000 | موقع العميل |
| http://localhost:3001 | لوحة التاجر |
| http://localhost:3002 | لوحة الإدارة |
| http://localhost:3003 | شاشة المندوب |

### 11. ادخل بحساب تجريبي

كلمة السر لكل الحسابات على جهازك: `Passw0rd!23`

> هذه الكلمة للتشغيل المحلي فقط. أي نشر حقيقي يولّد كلمة سر مختلفة لحسابات
> العرض ويكتبها في `/etc/gari-go/demo-credentials.txt` على السيرفر، ويطبعها مرة
> واحدة في نهاية النشر الناجح. انظر `docs/DEPLOY-ORACLE-VM.ar.md`.

| الحساب | المُعرِّف | أين يدخل |
| --- | --- | --- |
| عميل | `+201200000001` | موقع العميل |
| صاحب المتجر الأول | `+201000000001` | لوحة التاجر |
| صاحب المتجر الثاني | `+201000000002` | لوحة التاجر |
| مالك المنصة | `+201200000009` | لوحة الإدارة |

مالك المنصة يدخل برقم الموبايل. الموظفون يدخلون بالبريد الإلكتروني فقط، من لوحة الإدارة.

لا يوجد مندوب جاهز في البيانات التجريبية: مالك المنصة ينشئه من لوحة الإدارة ← المندوبون
(اسم، موبايل، كلمة سر، محافظة)، ثم يدخل به من شاشة المندوب على المنفذ 3003.

---

## ثالثًا: تشغيل الاختبارات

الاختبارات لا تكتفي بأن الكود موجود: تشغّل قاعدة بيانات نظيفة، وتُنشئ طلبًا، وتسلّمه،
وتصدر مرتجعًا، وتتحقق أن الدفتر متوازن.

على Linux أو macOS أو WSL:

```bash
./scripts/verify.sh
```

المتوقع في آخر سطر: `363 passed, 0 failed`.

السكربت في آخره يعيد قاعدة البيانات إلى حالتها النظيفة، فلن تجد فيه أثرًا لتجارب الاختبار.

على Windows بدون WSL، نفّذ الخطوات يدويًا في ثلاث نوافذ:

```bash
pnpm --filter @gari-go/db exec prisma migrate reset --force --skip-generate
pnpm db:seed
pnpm api:start
```

ثم في نافذة أخرى:

```bash
node scripts/smoke.mjs http://localhost:4000/api/v1
```

---

## رابعًا: استعادة نسخة من أرشيف

كل مرحلة تُسلَّم بطريقتين: ملف مضغوط، وملف git bundle يحمل تاريخ المشروع كاملًا.

من الملف المضغوط:

```bash
unzip gari-go-phase6.zip -d gari-go-restored
cd gari-go-restored/gari-go
```

من ملف git bundle (يحفظ كل الـ commits كما هي):

```bash
git clone gari-go-phase6.bundle gari-go-restored
cd gari-go-restored
git log --oneline | head
```

ثم تابع من الخطوة 2 في الأعلى (`pnpm install`).

---

## خامسًا: ما هو موجود وما ليس موجودًا

الموجود ويعمل ومُختبَر: هيكل المشروع، قاعدة البيانات والمخطط الكامل، عزل بيانات كل متجر
على مستوى قاعدة البيانات، المحافظات والمناطق، موقع العميل ولوحة التاجر ولوحة الإدارة
وشاشة المندوب، الموظفون والصلاحيات وسجل العمليات، محرك الأسعار الموحّد، تسجيل البائعين
بنوعين، رفع أوراق التاجر ومراجعتها، المندوبون وتوزيع الطلبات ونقدية التحصيل ومطابقتها،
المرتجعات، والتسويات بخطوة موافقة، والنسخ الاحتياطي والاستعادة.

الدفع الإلكتروني موجود لكنه **مُغلق بمفتاح**: يعمل فقط إذا فُتح `PAYMENTS_CARD_ENABLED`
على الخدمة، ولا يوجد مفتاح حقيقي ولا حساب Kashier بعد، ولم يُجرَّب على حساب حقيقي.

غير الموجود: حساب Kashier حقيقي، النشر على استضافة، وتطبيقات الموبايل (لم تُبنَ؛ شاشة
المندوب متاحة كموقع على المنفذ 3003).

الحالة التفصيلية لكل مرحلة في `docs/PHASE-STATUS.md`.

---

## خامسًا-ب: النسخ الاحتياطي والاستعادة

النسخة الاحتياطية تحفظ شيئين معًا: قاعدة البيانات، والملفات المرفوعة (أوراق التجار)،
مع ملف بيان فيه بصمة كل ملف.

```bash
./scripts/backup.sh
```

المتوقع: مجلد جديد تحت `backups/` فيه `database.dump` و`uploads.tar.gz` و`manifest.json`.

للاستعادة في قاعدة بيانات أخرى:

```bash
TARGET_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/gari_go_restored ./scripts/restore.sh backups/backup-XXXX
```

الاستعادة ترفض أي أرشيف لا تطابق بصمته البيان. ولإثبات أن الطريق كله يعمل:

```bash
./scripts/verify-backup.sh
```

المتوقع: `backup and restore verified: suite green on a restored copy, money identical after restore`،
وقبله سطر يقول إن الملف المرفوع عاد من النسخة المستعادة بنفس البصمة.

## خامسًا-ج: الدفع الإلكتروني

الدفع الإلكتروني مغلق افتراضيًا. لتشغيله على نسخة تجريبية فقط، ضع في `.env`:

```bash
PAYMENTS_CARD_ENABLED=true
KASHIER_MODE=local-stub
KASHIER_WEBHOOK_SECRET=أي-نص-طويل-تجريبي
```

وبدون هذه القيم يعمل كل شيء كما هو: الطلب بالدفع عند الاستلام لا يتأثر، والطلب بالبطاقة
يُرفض برسالة تقول إن المفتاح مغلق. لا يوضع أي مفتاح حقيقي في الملف ولا في الكود.

## خامسًا-د: المستندات

| الملف | ماذا يشرح |
| --- | --- |
| `docs/01-architecture.md` | كل جزء في المشروع وكيف تتصل الأجزاء |
| `docs/02-data-model.md` | المخطط والجداول |
| `docs/03-multi-tenancy.md` | عزل بيانات كل متجر داخل قاعدة البيانات نفسها |
| `docs/04-finance.md` | العمولة والأرصدة والتسويات والدفتر |
| `docs/05-payments-kashier.md` | تحصين إشعار الدفع، وحالة الدفع، والمفتاح المُغلق |
| `docs/06-geo.md` | المحافظات الـ27 وإضافة المناطق كبيانات |
| `docs/07-roadmap.md` | المراحل وما لم يُبنَ بقصد |
| `docs/08-local-development.md` | التشغيل والاختبار محليًا |
| `docs/09-security.md` | نموذج التهديد وما يحتاج مراجعة قبل تحريك المال |
| `docs/10-finance-refunds-settlements.md` | المرتجعات والتسويات بخطوة الموافقة |
| `docs/11-backup-and-security.md` | النسخ الاحتياطي، وحماية الحسابات، ورؤوس الأمان |
| `docs/MOBILE-BUILD.md` | بناء تطبيقات الموبايل، وأين توقف |
| `docs/PHASE-STATUS.md` | ما أُنجز، وما هو مفتوح، وما يحتاج قرارك |
| `design-reference/` | صفحات التصميم الأصلية المكتوبة بخط اليد، وهي مصدر ألوان العلامة |

حدّ الحزم: `@gari-go/shared` لا يستورد React ولا React Native، وما يحتاج `node:crypto`
مثل التحقق من توقيع Kashier موجود في `@gari-go/shared/server`. واجهة الويب في
`ui-web` وواجهة الموبايل في `ui-mobile`، وهذا الحدّ هو ما يسمح بنفس كود المجال أن يعمل
في المتصفح وعلى الموبايل.

## سادسًا: مشاكل متوقعة وحلولها

| ما تراه | السبب | الحل |
| --- | --- | --- |
| `password authentication failed for user "gari_app"` | قاعدة البيانات أُنشئت قبل إضافة السكربت الذي ينشئ الحساب | `docker compose -f infra/docker-compose.yml down -v` ثم كرّر من الخطوة 4 |
| `Environment variable not found: DATABASE_URL` | أمر قاعدة البيانات لم يجد `.env` | نفّذ `cp .env packages/db/.env` |
| `new row violates row-level security policy` | استعلام خرج عن نطاق المتجر | هذا هو الحماية تعمل، وليس خطأ إعداد |
| الموقع يفتح لكن لا تظهر بيانات | الخدمة المركزية متوقفة | تأكد أن نافذة الخطوة 8 ما زالت مفتوحة |
| `EADDRINUSE` | منفذ مستخدم | أغلق النافذة القديمة أو غيّر `API_PORT` في `.env` |

---

# English

The same guide, in English, for whoever works on this next.

## Prerequisites

Node.js 20.11+ (tested on 22), pnpm 9.12, Docker Desktop, git. Check with
`node -v && pnpm -v && docker -v && git -v`.

## From a fresh clone to a running system

```bash
unzip gari-go-phase6.zip          # or: git clone gari-go-phase6.bundle Gari-Go
cd gari-go                        # (Gari-Go, if you cloned the bundle)
pnpm install
cp .env.example .env
cp .env packages/db/.env
docker compose -f infra/docker-compose.yml up -d
pnpm --filter @gari-go/db exec prisma migrate deploy   # expect: All migrations have been applied.
pnpm db:seed                                            # expect: seed complete
pnpm build
pnpm api:start                                          # expect: Gari Go API listening on http://localhost:4000/api/v1
```

Then, in three more terminals:

```bash
pnpm web:customer   # http://localhost:3000
pnpm web:merchant   # http://localhost:3001
pnpm web:admin      # http://localhost:3002
pnpm web:driver     # http://localhost:3003
```

Health check: `curl http://localhost:4000/api/v1/health` returns
`{"status":"ok","database":"up","governorates":27,...}`.

Demo accounts for local work only, password `Passw0rd!23` (a deployed host
generates its own; see `docs/DEPLOY-ORACLE-VM.md`): customer `+201200000001`, merchant owners
`+201000000001` and `+201000000002`, platform owner `+201200000009`. Staff sign in
with email only.

## Tests

```bash
./scripts/verify.sh
```

Expect `363 passed, 0 failed`. The script resets the database at the end, so the
state you are left with is the clean seed, with no test rows in it.

Without bash, run the three steps by hand: `prisma migrate reset --force`,
`pnpm db:seed`, `pnpm api:start`, then `node scripts/smoke.mjs http://localhost:4000/api/v1`.

## Restoring a phase snapshot

Zip: `unzip gari-go-phase6.zip -d restored && cd restored/gari-go`.
Bundle: `git clone gari-go-phase6.bundle restored` keeps the full commit history.

## Where things stand

Finished and tested: schema, tenant isolation by row level security, geography,
the four web apps (customer, merchant, admin, driver), staff and permissions with
an audit trail, the single pricing pipeline, seller registration by type, seller
document upload with review, drivers and delivery assignment, cash-on-delivery
collection and reconciliation, refunds, settlements with an approval step, and
backup and restore.

Card payments exist but are **behind a switch that is off**. They run only when
`PAYMENTS_CARD_ENABLED=true` and a gateway secret are set, there is no real
Kashier key or account, and none of it has been tried against a live account.

Not built: a real payment account, deployment, and the mobile apps (the driver's
screen ships as a web app on port 3003). Details in `docs/PHASE-STATUS.md`.

## Backup and restore

`./scripts/backup.sh` writes `database.dump`, `uploads.tar.gz` (the seller
documents) and `manifest.json` with a hash of each. Restore into another
database with
`TARGET_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/gari_go_restored ./scripts/restore.sh backups/backup-XXXX`;
an archive whose hash does not match the manifest is refused. `./scripts/verify-backup.sh`
proves the whole path: the suite green on a restored copy, the uploaded document
served back with the same hash, and the merchant payable total identical.

## Card payments

Off by default. For a local try, set `PAYMENTS_CARD_ENABLED=true`,
`KASHIER_MODE=local-stub` and `KASHIER_WEBHOOK_SECRET=<any long local string>`.
Without them everything else behaves as before: cash orders are unaffected and a
card order is refused with a message saying the switch is off. No real key goes
in the file or in the code.

## Troubleshooting

`password authentication failed for user "gari_app"` means the database volume
predates the init script: `docker compose -f infra/docker-compose.yml down -v` and
repeat from step 4. `Environment variable not found: DATABASE_URL` means the db
package has no `.env`: `cp .env packages/db/.env`. A row level security error is
the guard working, not a misconfiguration.
