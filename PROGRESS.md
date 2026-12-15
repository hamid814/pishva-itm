# پیشرفت پروژه

## ۲۰۲۶-۱۲-۱۵ — فاز دوم، بازبینی قراردادها

- دامنهٔ تأییدشده — حذف قرارداد مادر و ثبت چهار یادآوری. Issue اختصاصی پیدا نشد. مرتبط با #2 (معیار قدیمی فرم) و #8 (تست‌ها). همگام‌سازی تغییرات با GitHub انجام نشده است.
- فایل‌های تغییرکرده — `src/models/Contract.js`، `src/utils/contracts.js`، `src/controllers/userController.js`، `src/seedUsers.js`، `client/src/components/pages/users/{EditUserSheet,Users}.jsx`، `test/contracts.test.js` و اسناد ریشه TODO، TASKS، PROGRESS، DECISIONS، CHANGELOG.
- قراردادها از طریق مالک گروه‌بندی می‌شوند. اعتبارسنجی شماره، حداقل یک قرارداد برای پیمانکار و ویرایش رکوردهای قدیمی حفظ شد.
- اتصال اولیه به MongoDB با ECONNREFUSED شکست خورد. راه‌اندازی توسط عامل تأیید نشد. پس از راه‌اندازی توسط مالک، تعریف ایندکس محلی بررسی و فقط ایندکس یکتای شرطی `contracts.user_1` با شرط `isPrimary: true` حذف شد. برابری سایر ایندکس‌ها قبل و بعد تأیید شد. اسناد قبلی بازنویسی نشدند.
- بررسی‌ها — `node --test` هر ۹ تست موفق، `node src/seedUsers.js --dry-run` اعتبارسنجی ۱۵۰ رکورد، `node --input-type=module -e "import './src/routes/index.js'"` موفق. در client دستور `node node_modules/eslint/bin/eslint.js src/components/pages/users` بدون پیام و `node --input-type=module -e "import {build} from 'vite';await build({build:{write:false},logLevel:'warn'})"` موفق بود.
- تست یکپارچهٔ موقت با `node --input-type=module` و MongoDB جدا موفق بود. ایجاد و افزودن قرارداد، جلوگیری از شمارهٔ تکراری، جست‌وجوی فارسی، رد ویرایش مبهم، ویرایش مستقل و سازگاری اطلاعات قبلی بررسی شد. دیتابیس آزمایشی پاک شد.
- باقی‌مانده — تست بصری مرورگر و مهاجرت داده‌ها انجام نشده‌اند. فیلدهای منسوخ در اسناد قبلی نادیده گرفته می‌شوند. قدم بعدی بررسی فرم و جدول با مالک است. انتقال مالکیت در دامنهٔ این تغییر نیست.

## ۲۰۲۶-۱۲-۱۵ — تفکیک مدیریت کاربران و قراردادها

- دامنهٔ تأییدشده در فاز دوم — یک ردیف برای هر قرارداد، فرم مستقل قرارداد و لینک تعداد قراردادها از فهرست کاربران. مرتبط با #1، #2، #4، #6، #7 و #8 در تصویر محلی. Issue اختصاصی در تصویر موجود نبود.
- بک‌اند — src/controllers/contractController.js، src/controllers/userController.js، src/models/Contract.js، src/routes/index.js. مسیرهای GET و PUT قرارداد، خواندن رکوردهای قدیمی، فیلتر مالک، اعتبارسنجی و مجوزهای قبلی.
- فرانت‌اند در client/src — App.jsx، components/pages/contracts/{ContractFields,Contracts}.jsx، components/pages/users/{CreateUser,EditUserSheet,Users}.jsx، services/{contractService,userService}.js. فرم مشترک مشخصات قرارداد برای ثبت اولین قرارداد و مدیریت مستقل.
- تست‌ها — test/contractController.test.js اضافه شد. node --test هر ۱۱ تست موفق. در client دستور node node_modules/eslint/bin/eslint.js src/App.jsx src/components/pages/users src/components/pages/contracts src/services/contractService.js src/services/userService.js بدون خطا و بیلد Vite با build({build:{write:false},logLevel:'warn'}) موفق بود.
- تست HTTP با node --input-type=module روی MongoDB موقت موفق بود. خواندن و ویرایش اسناد قدیمی و جدید، تاریخ شمسی، جست‌وجوی فارسی، فیلتر مالک، صفحه‌بندی، خطای تکرار، دسترسی و جلوگیری از تغییر مشخصات هویتی آزمایش شد. دیتابیس موقت پاک شد و داده‌های پروژه تغییری نکردند.
- باقی‌مانده — تست بصری مرورگر انجام نشده است. اضافه کردن قرارداد به مالک دارای قرارداد درون سند کاربر همچنان به مهاجرت قبلی وابسته است. گام بعدی بررسی بصری فرم‌ها با مالک است. تغییرات محلی همگام نشده‌اند. ROADMAP.md موجود نبود و برنامهٔ فازها تغییری نکرد.

## ۲۰۲۶-۱۲-۱۵ — ثبت هم‌زمان چند قرارداد در فرم ایجاد کاربر

- فاز دوم، مرتبط با #1، #4، #6 و #8 در تصویر محلی. ثبت حساب پیمانکار با یک یا چند قرارداد، حفظ ترتیب نقش و رمز پیش از فیلدهای شرطی و نگهداری حداقل یک ردیف انجام شد.
- فایل‌ها — client/src/components/pages/users/CreateUser.jsx، client/src/components/pages/contracts/ContractFields.jsx، client/src/store/slices/userSlice.js، src/controllers/userController.js، src/utils/contracts.js و test/createUserContracts.test.js.
- node --test هر ۱۴ تست موفق شد. node src/seedUsers.js --dry-run تعداد ۱۵۰ رکورد را تأیید کرد. در client دستور node node_modules/eslint/bin/eslint.js src/components/pages/users/CreateUser.jsx src/components/pages/contracts/ContractFields.jsx src/store/slices/userSlice.js و بیلد Vite با write:false موفق بودند.
- تست HTTP با node --input-type=module روی MongoDB موقت موفق بود. ثبت دو قرارداد، درخواست قدیمی تک‌قراردادی، ثبت کارمند، رد قرارداد دوم تکراری یا نامعتبر و پاک‌سازی پس از خطای شبیه‌سازی‌شده ذخیره حساب بررسی شد. دیتابیس موقت پاک شد.
- در تست فرم ابتدا خواندن خروجی Vite به‌صورت آرایه خطا داد و اجرای محدود Edge خروجی نداد. پس از اصلاح اسکریپت و اجرای تأییدشده Edge --headless با پروفایل موقت و احراز هویت شبیه‌سازی‌شده، ثابت ماندن مختصات نقش و رمز، ترتیب فرم، یکتایی شناسه‌ها، افزودن و حذف و حفظ مقادیر تأیید شد. ثبت از مرورگر متصل به API واقعی و تست روی موبایل انجام نشد.
- مانع شناخته‌شده برای فرم وجود ندارد. MongoDB مستقل در صورت قطع ناگهانی فرایند تضمین تراکنش چندسندی ندارد. قدم بعدی بررسی تجربه فرم توسط مالک است. داده‌های پروژه و GitHub تغییر نکردند.

### 2026-12-15 — رابط پیمانکار حقوقی (#1 و #2)
در CreateUser.jsx و EditUserSheet.jsx بخش مشترک ContactInfoFields.jsx زیر نقش‌ها قرار گرفت. شرط حقوقی و پیمانکار و API حفظ شد. CHANGELOG.md و TASKS.md محلی به‌روز شدند.
node --test هر ۱۴ تست موفق، ESLint پوشه users و build حافظه‌ای Vite موفق، git diff --check فقط هشدار پایان خط. مانع شناخته‌شده‌ای نیست. بررسی مرورگری نمایش و بازخوانی پس از ذخیره انجام نشده و گام بعدی است.
