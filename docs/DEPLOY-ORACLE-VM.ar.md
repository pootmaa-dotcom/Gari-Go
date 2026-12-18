# نشر جاري جو على جهاز Oracle Cloud Always Free

[English](./DEPLOY-ORACLE-VM.md) | العربية

أقصر طريق صادق من جهاز جديد على Oracle إلى واجهة API تعمل بـ HTTPS ويستطيع
الموبايل الوصول إليها. الكلام هنا عن Ubuntu 22.04 أو 24.04، بمعالج ARM
(Ampere A1) أو AMD، ومن غير شراء نطاق: اسم من `sslip.io` يعطيك شهادة HTTPS
حقيقية بلا دومين.

كل الأوامر هنا يمكن تكرارها بأمان: لو فشل شيء في المنتصف، أصلح السبب وأعد
تشغيل نفس الأمر.

---

## ما يحتاجه الجهاز

| المكوّن | لماذا | ملاحظة |
| --- | --- | --- |
| Node 20 | تشغيل الـ API | يثبّته `install-server.sh` |
| Postgres 16 | قاعدة البيانات | بوستجرس عادي، بدون أي إضافات |
| Caddy | HTTPS أمام الـ API | شهادة حقيقية وتجديد تلقائي |
| IP عام | حتى يصل الموبايل | Oracle يعطي واحدًا لكل جهاز |
| مساحة تخزين | أوراق المتاجر | قرص النظام يكفي، وقرص منفصل أفضل |

الـ API نفسه يحتاج نحو 120 ميجابايت من الذاكرة، ولا يشغّل أي مهام مجدولة أو
عمليات في الخلفية.

---

## 1. إنشاء الجهاز (من لوحة Oracle، نحو عشر دقائق)

1. Compute ← Instances ← **Create instance**.
2. الصورة: **Ubuntu 24.04** (أو 22.04). الشكل: `VM.Standard.A1.Flex` بـ 2 OCPU
   و12 جيجابايت، أو `VM.Standard.E2.1.Micro`. لو ظهرت رسالة *out of host
   capacity*، جرّب نطاق توفر آخر أو شكل AMD.
3. **اختر شكلًا مكتوبًا عليه أنه Always Free eligible، وتأكد من اللافتة في
   اللوحة قبل الإنشاء.** السعة المتاحة لهذه الأشكال تختلف من منطقة إلى أخرى
   وتغيب أحيانًا، والشكل الذي يغطيه *رصيد التجربة* ليس الشيء نفسه: يعمل على
   رصيد 300 دولار لمدة 30 يومًا، ثم يبدأ الحساب عليه بمجرد انتهاء التجربة.
   الأشكال المشمولة هي الاثنان أعلاه؛ ولو لم يوجد أي منهما في منطقتك، توقّف
   واختر منطقة أخرى بدلًا من أخذ شكل مدفوع.
4. أضف مفتاح SSH الخاص بك.
5. بعد التشغيل، سجّل **عنوان IPv4 العام**.
6. Networking ← شبكتك ← Security List (أو NSG): اسمح بـ **TCP 80** و
   **TCP 443** من `0.0.0.0/0`. المنفذ 22 مفتوح أصلًا. من غير هذه الخطوة لا
   تُصدر الشهادة ولا يصل أي شيء.

اسم المضيف، بدون نطاق، هو العنوان نفسه مع تحويل النقاط إلى شرطات وإضافة
`.sslip.io`:

```
130.61.12.34   ->   130-61-12-34.sslip.io
```

---

## 2. نقل الكود إلى الجهاز

من جهازك، في جذر المستودع:

```bash
rsync -a --delete \
  --exclude node_modules --exclude .next --exclude dist --exclude var \
  ./ ubuntu@130.61.12.34:/tmp/gari-go/
```

ثم على الجهاز:

```bash
sudo mkdir -p /srv/gari-go
sudo rsync -a /tmp/gari-go/ /srv/gari-go/
sudo chown -R ubuntu:ubuntu /srv/gari-go
```

(سكربت التثبيت ينشئ مستخدم الخدمة `garigo`، وهو يقرأ الكود ولا يكتب فيه.)

---

## 3. تجهيز الجهاز

```bash
cd /srv/gari-go
sudo GARI_HOST=130-61-12-34.sslip.io ./scripts/deploy/install-server.sh
```

يثبّت Node 20 وPostgres 16 وCaddy والأدوات، وينشئ مستخدم `garigo`، ومالك قاعدة
البيانات `gari`، وقاعدة `gari_go`، ومجلد الأوراق خارج أي جذر ويب، وملف
`/etc/gari-go/api.env` بمفاتيح JWT مولّدة، ووحدة systemd، وموقع Caddy، ويفتح
80/443 في `ufw`.

الإعدادات في `/etc/gari-go/deploy.env` (صلاحياته 600) و**لا يُستبدل** عند
إعادة التشغيل. عدّله هناك لتغيير اسم المضيف أو مسار الأوراق أو المنافذ.

الأوراق افتراضيًا في `/var/lib/gari-go/uploads`. لو أردت قرصًا منفصلًا، اربطه
وضع `GARI_UPLOADS_DIR=/mnt/gari-data/uploads` في `deploy.env` قبل التثبيت.
عملية الـ API لا تستطيع الكتابة في أي مكان آخر: الوحدة تضبط
`ProtectSystem=strict` وتسمح لهذا المجلد وحده.

---

## 4. البناء والترحيل والبذر والتشغيل

```bash
cd /srv/gari-go
sudo ./scripts/deploy/deploy-app.sh
```

يشغّل `pnpm install`، ويبني كل الحزم، ويولّد Prisma client، وينفّذ
`prisma migrate deploy` **بصلاحية مالك قاعدة البيانات**، ثم البذر (upserts
قابلة للتكرار)، ويضبط كلمة سر الدور `gari_app` لتطابق البيئة، ويعيد تشغيل
`gari-go-api`، وينتظر `/api/v1/health`.

استخدم `--no-seed` في المرات التالية إن لم ترد لمس البيانات.

### حسابات العرض تأخذ كلمة سر جديدة

كلمة السر في README (`Passw0rd!23`) لجهازك. هذا السيرفر يرد على الإنترنت، لذلك
`deploy-app.sh` يولّد كلمة سر مختلفة من 16 حرفًا للحسابات المزروعة الأربعة
(بائعان، وعميل، ومدير المنصة)، ويكتبها في `/etc/gari-go/demo-credentials.txt`
(صلاحيات 640، `root:garigo`)، ويطبعها مرة واحدة في نهاية نشر ناجح. سلّمها له
بشكل خاص؛ لا تضعها في رسالة تنتقل مع صورة شاشة ولا في المستودع.

تُولّد مرة واحدة وتُستخدم في النشرات التالية، فلا تتغير تحته. لإجبار كلمة جديدة:

```bash
sudo ./scripts/deploy/rotate-demo-password.sh --rotate
```

وللإبقاء على كلمة السر الموثقة عن قصد (جهاز اختبار خاص):

```bash
sudo ./scripts/deploy/deploy-app.sh --keep-demo-password
```

التدوير يرفع أيضًا إصدار التوكن لكل حساب، فتنتهي الجلسات المفتوحة بكلمة السر
القديمة فورًا.

للتأكد على الجهاز نفسه:

```bash
systemctl status gari-go-api
journalctl -u gari-go-api -n 50 --no-pager
curl -s http://127.0.0.1:4000/api/v1/health
```

---

## 5. إثبات أنه يعمل من الخارج

من جهازك أو من الجهاز، لا فرق:

```bash
./scripts/deploy/verify-deployment.sh https://130-61-12-34.sslip.io
```

يطبع سطر `PASS` أو `FAIL` لكل فحص، وينتهي بخطأ إن فشل أي شيء:

- `/api/v1/health` يرد 200 وقاعدة البيانات تعمل و27 محافظة مزروعة
- النقل HTTPS (الموبايل يرفض HTTP العادي)
- البائع المزروع يسجّل الدخول ويقرأ متجره عبر العنوان العام
- العميل يسجّل الدخول، يقرأ عنوانه، ينشئ طلبًا حقيقيًا ويقرأه مرة أخرى
- ورقة البائع تعود لصاحبها، وتُرفض بدون توكن (401) وتُرفض لعميل آخر (403)
- لا يوجد أي مسار ثابت (`/media/...` أو `/uploads/...` أو `/files/...`) يقدّم
  تلك الورقة

### بوابة الإنتاج، مُتحقَّق منها على الجهاز المنشور

آخر مجموعتين من الفحوص هي بوابة الأوراق، وتعمل على السيرفر الحقيقي لا على
جهازك. للتأكد يدويًا أيضًا:

```bash
# 1. رفع ورقة كالبائع (يجب أن يعود 201)
PW=$(sudo sed -n 's/^password=//p' /etc/gari-go/demo-credentials.txt)
TOKEN=$(curl -s https://HOST/api/v1/auth/login -H 'content-type: application/json' \
  -d "{\"phone\":\"+201000000001\",\"password\":\"$PW\"}" | jq -r .accessToken)
MID=$(curl -s https://HOST/api/v1/auth/login -H 'content-type: application/json' \
  -d "{\"phone\":\"+201000000001\",\"password\":\"$PW\"}" | jq -r '.user.merchantIds[0]')
curl -s -o /dev/null -w '%{http_code}\n' https://HOST/api/v1/merchant/verifications/STORE_FRONT_PHOTO/file \
  -H "authorization: Bearer $TOKEN" -H "x-merchant-id: $MID" \
  -H 'content-type: application/pdf' -H 'x-file-name: check.pdf' --data-binary @check.pdf

# 2. بدون توكن يجب أن يعود 401، وبتوكن عميل آخر 403
curl -s -o /dev/null -w '%{http_code}\n' https://HOST/api/v1/merchant/verifications/STORE_FRONT_PHOTO/file

# 3. الملف يجب ألا يوجد كمسار ثابت (كلها 404)
for p in media/products/check.pdf uploads/check.pdf uploads/sellers/check.pdf files/check.pdf; do
  curl -s -o /dev/null -w "$p %{http_code}\n" "https://HOST/api/v1/$p"
done
```

وعلى الجهاز، تأكد أين البايتات فعلًا:

```bash
sudo find /var/lib/gari-go/uploads -type f | head
sudo -u garigo test -r /var/lib/gari-go/uploads && echo "readable only by the service user"
```

المجلد صلاحياته `750` ومملوك لـ `garigo`، وخارج `/srv/gari-go` وخارج أي جذر
ويب، وCaddy يرد 404 على `/uploads/*` و`/var/*` و`/srv/*` و`/files/*`
و`/documents/*` قبل أن يصل الطلب إلى الـ API.

---

## 6. توجيه تطبيق التاجر إلى العنوان الجديد

سطر واحد في `apps/merchant-app/eas.json` داخل بروفايل `preview`:

```json
"env": { "GARI_API_URL": "https://130-61-12-34.sslip.io/api/v1" }
```

ثم:

```bash
pnpm --filter @gari-go/merchant-app build:android
```

`app.config.js` يقرأ `GARI_API_URL` ويكتبها في `extra.apiUrl`، وهي ما يستخدمه
التطبيق عند التشغيل. لو بنيت بدون ضبطها، يعود التطبيق إلى القيمة المؤقتة في
`app.json` ولن يتصل. ولو بنيت بقيمة خاطئة، يمكن إنقاذ النسخة من شاشة الدخول:
خانة عنوان الـ API هناك قابلة للتعديل قبل تسجيل الدخول.

---

## 7. اليوم التالي

```bash
# السجلات
journalctl -u gari-go-api -f
journalctl -u caddy -f

# إعادة التشغيل بعد تغيير في الكود
cd /srv/gari-go && sudo ./scripts/deploy/deploy-app.sh --no-seed

# نسخ احتياطي (قاعدة البيانات والأوراق، مع تحقق)
sudo ./scripts/backup.sh /var/backups/gari-go
```

### الجهاز ليس نسخة احتياطية

نسخة احتياطية على الجهاز نفسه ليست نسخة احتياطية: تُحذف مع الجهاز، ويقرأها
أي شخص يصل إلى صلاحيات الجذر فيه. ملف قاعدة البيانات وأرشيف الأوراق يجب أن
يخرجا من الجهاز.

`./scripts/backup.sh /var/backups/gari-go` يكتب مجلدًا واحدًا بتاريخ يحمل ملف
قاعدة البيانات والأوراق وبيانًا بالمحتوى. ثم اسحبه:

```bash
# من جهازك، بعد كل نسخة
rsync -a --delete ubuntu@130.61.12.34:/var/backups/gari-go/ ~/gari-go-backups/
```

أين تحفظه: في أي مكان غير هذا الجهاز. جهاز المالك يكفي الآن؛ وجهاز ثانٍ ضمن
Always Free أو أي تخزين يدفع فيه أصلًا أفضل، لأن لابتوبًا يتعطل يأخذ النسخة معه.
احتفظ بآخر نسخ قليلة واختبر واحدة من حين لآخر بـ
`TARGET_DATABASE_URL=... ./scripts/restore.sh <backup dir>` على قاعدة مؤقتة،
وهو ما يفعله `./scripts/verify-backup.sh` بالضبط.

على الجهاز في cron، كما في `docs/11-backup-and-security.md`:

```
0 */6 * * * cd /srv/gari-go && ./scripts/backup.sh /var/backups/gari-go
```

مجلد الأوراق جزء من ذلك الأرشيف؛ ولو كان على قرص مربوط، تأكد أن القرص مربوط قبل
تشغيل المهمة. وأبقِ الـ rsync يعمل من جهتك: مهمة على الجهاز لا يسحبها أحد هي
نسخة، لا نسخة احتياطية.

---

## ما ليس في هذا النشر

- **لا مدفوعات بالبطاقة.** `PAYMENTS_CARD_ENABLED` غير مضبوط، فيبقى خيار
  البطاقة مغلقًا ولا يُعرض إلا الدفع عند الاستلام. هذا مطابق لملاحظة المرحلة:
  Kashier غير مُختبَر على حساب حقيقي.
- **لا نطاق مخصص.** `sslip.io` كافٍ للتجربة. النطاق الحقيقي سجل DNS وسطر واحد
  في `deploy.env` وإعادة تشغيل سكربت التثبيت.
- **جهاز واحد بلا تكرار.** لو سقط الجهاز توقف الـ API. طريق الاستعادة هو
  النسخ الاحتياطي، لا عقدة ثانية.
- **Oracle قد تستعيد جهازًا خاملًا** ضمن Always Free لو بقي، سبعة أيام،
  الإنتاجية المئوية 95 للـ CPU والشبكة والذاكرة كلها تحت 20%. الـ API
  المستخدم يبقى فوق ذلك، والمهجور ربما لا.

## حل المشاكل

| الأعراض | السبب والحل |
| --- | --- |
| `out of host capacity` في Oracle | جرّب نطاق توفر آخر، أو شكل AMD المصغّر |
| Caddy لا يخدم شيئًا ولا تُصدر الشهادة | المنفذان 80/443 ما زالا مغلقين في Security List، أو الاسم لا يُترجم إلى IP |
| `502` من Caddy | الـ API متوقف: `systemctl status gari-go-api` ثم `journalctl -u gari-go-api -n 80` |
| `prisma: cannot find module '.prisma/client'` | لم يُنفّذ `pnpm db:generate`؛ أعد تشغيل `deploy-app.sh` |
| الدخول يعمل محليًا ويفشل على الموبايل | البناء يستخدم `apiUrl` المؤقتة؛ اضبط `GARI_API_URL` وأعد البناء |
| `permission denied for table ...` | الترحيل جرى بدور خاطئ؛ أعد `deploy-app.sh` فهو يستخدم `DATABASE_URL_MIGRATE` |
| الأوراق تختفي بعد إعادة التشغيل | `UPLOADS_DIR` يشير إلى مسار مؤقت؛ انقلها تحت `/var/lib/gari-go` أو قرص مربوط |
