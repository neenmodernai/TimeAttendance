-- supabase/migrations/007_requests_line_test.sql
-- Run once in Supabase Dashboard > SQL Editor, after 006. Safe to run again.
-- Request/ticket menu (HR, ACC, Management), equipment list, LINE linking, owner's test employee.

-- 1) Employees: test account + LINE link
alter table employees add column if not exists is_test boolean not null default false;
alter table employees add column if not exists line_user_id text;
alter table employees add column if not exists line_linked_at timestamptz;
create unique index if not exists employees_line_user on employees (line_user_id) where line_user_id is not null;

-- One-time codes: staff send the code to the company's LINE account to link it
create table if not exists line_codes (
  code         text primary key,
  employee_id  uuid not null references employees(id) on delete cascade,
  expires_at   timestamptz not null
);

-- LINE reminders are logged separately from email reminders
alter table notification_log drop constraint if exists notification_log_kind_check;
alter table notification_log add constraint notification_log_kind_check
  check (kind in ('morning','evening','line_morning','line_evening'));

-- 2) Who works for each team (they use their normal PIN login)
create table if not exists team_members (
  team         text not null check (team in ('HR','ACC','MGMT')),
  employee_id  uuid not null references employees(id) on delete cascade,
  primary key (team, employee_id)
);

-- 3) Request types. mode: ack = acknowledge only, approve = needs approve/reject.
--    confidential: details never go to Kaneo, LINE or email. fields: {"date":"req","files":"opt",...}
create table if not exists request_types (
  code          text primary key check (code ~ '^[a-z0-9_]{2,20}$'),
  team          text not null check (team in ('HR','ACC','MGMT')),
  category      text not null,
  name          text not null,
  urgency       text not null default 'normal' check (urgency in ('urgent','normal','general')),
  mode          text not null default 'ack' check (mode in ('ack','approve')),
  confidential  boolean not null default false,
  fields        jsonb not null default '{}',
  hint          text,
  active        boolean not null default true,
  sort          int not null default 9999
);

-- 4) Requests and their history
create table if not exists requests (
  id            uuid primary key default gen_random_uuid(),
  no            bigint generated always as identity unique,
  employee_id   uuid not null references employees(id) on delete cascade,
  type_code     text references request_types(code) on update cascade on delete set null,
  team          text not null check (team in ('HR','ACC','MGMT')),
  title         text not null,
  urgency       text not null check (urgency in ('urgent','normal','general')),
  mode          text not null check (mode in ('ack','approve')),
  confidential  boolean not null default false,
  details       text not null,
  data          jsonb not null default '{}',
  files         jsonb not null default '[]',
  status        text not null default 'pending'
                check (status in ('pending','acknowledged','approved','in_progress','waiting','done','rejected')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  kaneo_state   text not null default 'none' check (kaneo_state in ('none','creating','ok','error')),
  kaneo_task_id text,
  kaneo_url     text,
  kaneo_error   text
);
create index if not exists requests_team_status on requests (team, status, created_at desc);
create index if not exists requests_employee on requests (employee_id, created_at desc);

create table if not exists request_events (
  id          bigint generated always as identity primary key,
  request_id  uuid not null references requests(id) on delete cascade,
  status      text not null,
  note        text,
  by_name     text not null,
  created_at  timestamptz not null default now()
);
create index if not exists request_events_req on request_events (request_id, created_at);

-- 5) Equipment list (copied from the "OFMP PC Spec List" sheet; refreshed from the HR menu)
create table if not exists equipment (
  code        text primary key,
  kind        text not null,
  model       text,
  holder      text,
  location    text,
  updated_at  timestamptz not null default now()
);

-- 6) Private file storage for attachments (10 MB per file, images / PDF / Office)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('requests','requests',false,10485760,array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

-- 7) Lock everything down (server-only access, same as the other tables)
alter table line_codes     enable row level security;
alter table team_members   enable row level security;
alter table request_types  enable row level security;
alter table requests       enable row level security;
alter table request_events enable row level security;
alter table equipment      enable row level security;
revoke all on line_codes, team_members, request_types, requests, request_events, equipment from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- 8) Starting list of request types (HR's document + accounting's 4 topics + suggestions for management)
insert into request_types (code,team,category,name,urgency,mode,confidential,fields,hint,sort)
select lower(team)||'_'||lpad((row_number() over (partition by team order by g,i))::text,3,'0'), team, category, name, urgency, mode, conf, fields::jsonb, hint, (row_number() over (order by g,i))*10
from (values
(1,'HR','เร่งด่วน: อาคารและสาธารณูปโภค','urgent','ack',false,'{"location":"req","files":"opt"}',null,array['ไฟฟ้าดับภายในบริษัท']),
(2,'HR','เร่งด่วน: อาคารและสาธารณูปโภค','urgent','ack',false,'{"location":"req","files":"opt"}','หากมีไฟไหม้ โทร 199 · เจ็บป่วยฉุกเฉิน โทร 1669 · เหตุร้าย โทร 191 ก่อน แล้วจึงแจ้งในระบบ',array['พบประกายไฟ / กลิ่นไหม้ / ไฟฟ้าลัดวงจร']),
(3,'HR','เร่งด่วน: อาคารและสาธารณูปโภค','urgent','ack',false,'{"location":"req","files":"opt"}',null,array['น้ำประปาไม่ไหล','ท่อน้ำแตก / น้ำรั่ว / น้ำท่วม','หลังคารั่วหรือมีน้ำหยดในพื้นที่ทำงาน','ประตูสำนักงานล็อกไม่ได้','แอร์ไม่ทำงานในพื้นที่สำคัญ']),
(4,'HR','เร่งด่วน: ความปลอดภัย','urgent','ack',false,'{"location":"req","files":"opt"}','หากมีไฟไหม้ โทร 199 · เจ็บป่วยฉุกเฉิน โทร 1669 · เหตุร้าย โทร 191 ก่อน แล้วจึงแจ้งในระบบ',array['พบเหตุการณ์ผิดปกติภายในบริษัท','พบทรัพย์สินบริษัทสูญหาย','พบเหตุบุคคลภายนอกเข้าพื้นที่โดยไม่ได้รับอนุญาต','พบอุปกรณ์หรือพื้นที่ที่อาจก่อให้เกิดอันตราย','เกิดอุบัติเหตุภายในสถานที่ทำงาน','พบเหตุเพลิงไหม้หรือควันไฟ']),
(5,'HR','เร่งด่วน: ระบบการทำงานขัดข้อง','urgent','ack',false,'{"location":"req","files":"opt"}',null,array['อินเทอร์เน็ตหรือระบบเครือข่ายขัดข้องทั้งสำนักงาน','ระบบไฟฟ้าหรืออุปกรณ์ส่วนกลางขัดข้องจนไม่สามารถทำงานได้','ระบบรักษาความปลอดภัยมีปัญหา']),
(6,'HR','แจ้งซ่อม','normal','ack',false,'{"location":"req","files":"opt"}',null,array['แจ้งแอร์ไม่เย็น','แจ้งหลอดไฟเสีย / ไฟไม่ติด','แจ้งปลั๊กไฟหรือสวิตช์ไฟชำรุด','แจ้งพัดลมชำรุด','แจ้งประตู / หน้าต่างชำรุด','แจ้งโต๊ะ / เก้าอี้ชำรุด','แจ้งอุปกรณ์ส่วนกลางชำรุด']),
(7,'HR','อาคารสถานที่และความสะอาด','normal','ack',false,'{"location":"req","files":"opt"}',null,array['แจ้งพื้นที่สำนักงานไม่สะอาด','แจ้งห้องน้ำไม่สะอาด','แจ้งถังขยะเต็ม / ขยะตกค้าง','แจ้งพบแมลงหรือสัตว์รบกวน','แจ้งพื้นที่สำนักงานไม่เป็นระเบียบ','แจ้งพื้น / ผนัง / เพดานชำรุด','แจ้งขอทำความสะอาดพื้นที่เพิ่มเติม']),
(8,'HR','วัสดุและอุปกรณ์สำนักงาน','normal','approve',false,'{"qty":"req","date":"opt","files":"opt"}',null,array['ขอเบิกเครื่องเขียน','ขอเบิกกระดาษ / หมึกพิมพ์','ขอเบิกอุปกรณ์สำนักงาน','ขอเบิกอุปกรณ์ทำความสะอาด','ขออุปกรณ์ทำงานเพิ่มเติม']),
(9,'HR','วัสดุและอุปกรณ์สำนักงาน','normal','ack',false,'{"location":"opt","files":"opt"}',null,array['แจ้งวัสดุสำนักงานหมดหรือไม่เพียงพอ']),
(10,'HR','ธุรการและการประสานงาน','normal','approve',false,'{"date":"req","time":"req","location":"req"}','ช่อง “สถานที่” ให้ใส่ปลายทาง',array['ขอใช้รถบริษัท']),
(11,'HR','ธุรการและการประสานงาน','normal','approve',false,'{"date":"req","time":"req","location":"opt"}',null,array['ขอใช้ห้องประชุม','ขอใช้พื้นที่ส่วนกลาง']),
(12,'HR','ธุรการและการประสานงาน','normal','ack',false,'{"date":"opt","location":"opt","vendor":"opt","files":"opt"}',null,array['ขอประสานงานกับช่างหรือผู้ให้บริการภายนอก']),
(13,'HR','ธุรการและการประสานงาน','normal','ack',false,'{"location":"opt","files":"opt"}',null,array['แจ้งปัญหาการใช้งานพื้นที่ส่วนกลาง']),
(14,'HR','งานบุคคล','general','ack',true,'{"date":"opt","qty":"opt"}','ระบุว่านำไปใช้ทำอะไร และภาษาไทยหรืออังกฤษ',array['ขอหนังสือรับรองการทำงาน','ขอหนังสือรับรองเงินเดือน']),
(15,'HR','งานบุคคล','general','ack',true,'{"new_value":"req","date":"opt","files":"opt"}',null,array['แจ้งเปลี่ยนแปลงข้อมูลส่วนตัว','แจ้งเปลี่ยนแปลงที่อยู่ / เบอร์โทรศัพท์']),
(16,'HR','งานบุคคล','general','ack',true,'{"files":"req","date":"opt"}','แนบรูปหน้าสมุดบัญชี · HR จะโทรยืนยันกับคุณก่อนเปลี่ยนทุกครั้ง',array['แจ้งเปลี่ยนบัญชีธนาคาร']),
(17,'HR','งานบุคคล','general','ack',true,'{}',null,array['สอบถามสัญญาจ้าง','สอบถามการทดลองงาน','สอบถามการประเมินผลการทำงาน','สอบถามการปรับเงินเดือน']),
(18,'HR','งานบุคคล','general','ack',true,'{"date":"req","files":"opt"}','ช่อง “วันที่” ให้ใส่วันทำงานวันสุดท้ายที่ต้องการ',array['แจ้งความประสงค์ลาออก']),
(19,'HR','การลาและเวลาทำงาน','general','ack',false,'{}',null,array['สอบถามสิทธิวันลา','สอบถามวันหยุดประจำปี']),
(20,'HR','การลาและเวลาทำงาน','general','approve',false,'{"date":"req","time":"req","files":"opt"}','ระบุว่าเป็นเวลาเข้าหรือออก และเหตุผลที่ไม่ได้ลงเวลา',array['แจ้งแก้ไขเวลาเข้า-ออกงาน']),
(21,'HR','การลาและเวลาทำงาน','general','ack',false,'{"date":"req","time":"opt","files":"opt"}',null,array['แจ้งมาสาย / ขาดงาน']),
(22,'HR','การลาและเวลาทำงาน','general','ack',false,'{}',null,array['สอบถามระเบียบการลงเวลาทำงาน']),
(23,'HR','เงินเดือนและสวัสดิการ','general','ack',true,'{"files":"opt"}',null,array['สอบถามเงินเดือน / ค่าจ้าง','สอบถามการหักเงินเดือน','สอบถามค่าล่วงเวลา (OT)','สอบถามประกันสังคม']),
(24,'HR','เงินเดือนและสวัสดิการ','general','ack',false,'{}',null,array['สอบถามสิทธิประโยชน์และสวัสดิการ']),
(25,'HR','เงินเดือนและสวัสดิการ','general','ack',true,'{"files":"opt"}',null,array['แจ้งปัญหาการรับเงินเดือน']),
(26,'HR','กฎระเบียบ คำปรึกษา และข้อเสนอแนะ','general','ack',false,'{}',null,array['สอบถามกฎระเบียบบริษัท','สอบถามข้อบังคับการทำงาน']),
(27,'HR','กฎระเบียบ คำปรึกษา และข้อเสนอแนะ','general','ack',true,'{"files":"opt"}',null,array['ขอคำปรึกษาจาก HR','แจ้งปัญหาในการทำงาน','แจ้งปัญหากับเพื่อนร่วมงาน','แจ้งปัญหากับหัวหน้างาน','ร้องเรียน / เสนอแนะ']),
(28,'HR','กฎระเบียบ คำปรึกษา และข้อเสนอแนะ','general','ack',false,'{"files":"opt"}',null,array['แจ้งข้อเสนอแนะเพื่อปรับปรุงบริษัท']),
(29,'HR','เรื่องอื่น ๆ','general','ack',false,'{"date":"opt","files":"opt"}',null,array['แจ้งขอเอกสารทั่วไป']),
(30,'HR','เรื่องอื่น ๆ','general','ack',false,'{"location":"opt","files":"opt"}',null,array['แจ้งทรัพย์สินบริษัทสูญหาย (กรณีไม่เร่งด่วน)']),
(31,'HR','เรื่องอื่น ๆ','general','ack',false,'{"files":"opt"}',null,array['แจ้งขอความช่วยเหลือจาก HR','ติดต่อเรื่องอื่น ๆ']),
(32,'HR','IT: การใช้งานระบบ','normal','ack',false,'{"system":"req","files":"opt"}',null,array['สอบถามวิธีการใช้งานระบบต่าง ๆ','ขอคำแนะนำการใช้งานระบบ','แจ้งปัญหาการเข้าใช้งานระบบ']),
(33,'HR','IT: การใช้งานระบบ','normal','ack',false,'{"system":"req"}','ห้ามพิมพ์รหัสผ่านลงในคำขอ',array['แจ้งลืมรหัสผ่าน / ขอรีเซ็ตรหัสผ่าน']),
(34,'HR','IT: การใช้งานระบบ','normal','approve',false,'{"system":"req","files":"opt"}',null,array['แจ้งขอเพิ่มสิทธิ์การเข้าใช้งานระบบ']),
(35,'HR','IT: การใช้งานระบบ','normal','ack',false,'{"system":"req","files":"opt"}',null,array['แจ้งขอแก้ไขข้อมูลผู้ใช้งาน','แจ้งปัญหาการบันทึกข้อมูลในระบบ','แจ้งปัญหาข้อมูลไม่แสดง / ข้อมูลไม่ถูกต้อง','แจ้งระบบค้าง / ระบบขัดข้อง','แจ้งปัญหาการเชื่อมต่อระหว่างระบบ']),
(36,'HR','IT: การใช้งานระบบ','normal','approve',false,'{"system":"req","files":"opt"}',null,array['ขอเพิ่มผู้ใช้งานใหม่']),
(37,'HR','IT: การใช้งานระบบ','normal','ack',false,'{"system":"req","files":"opt"}',null,array['แจ้งยกเลิกสิทธิ์ผู้ใช้งานที่ลาออก']),
(38,'HR','IT: ระบบงานภายในบริษัท','normal','ack',false,'{"files":"opt"}',null,array['สอบถามการใช้งานระบบจัดซื้อ','สอบถามการใช้งานระบบ Kaneo','สอบถามการใช้งานระบบ FlowAccount']),
(39,'HR','IT: ระบบงานภายในบริษัท','normal','ack',false,'{"system":"req","files":"opt"}',null,array['สอบถามการใช้งานระบบอื่น ๆ ภายในบริษัท']),
(40,'HR','IT: อุปกรณ์และเทคโนโลยี','normal','ack',false,'{"equipment":"req","location":"opt","files":"opt"}',null,array['แจ้งคอมพิวเตอร์มีปัญหา','แจ้งเครื่องพิมพ์ / เครื่องสแกนมีปัญหา']),
(41,'HR','IT: อุปกรณ์และเทคโนโลยี','normal','ack',false,'{"location":"req","files":"opt"}',null,array['แจ้งอินเทอร์เน็ต / Wi-Fi ขัดข้อง']),
(42,'HR','IT: อุปกรณ์และเทคโนโลยี','normal','ack',false,'{"equipment":"opt","location":"opt","files":"opt"}',null,array['แจ้งอุปกรณ์ IT ชำรุด']),
(43,'HR','IT: อุปกรณ์และเทคโนโลยี','normal','ack',false,'{"equipment":"req","location":"opt","files":"opt"}',null,array['ขอความช่วยเหลือในการติดตั้งโปรแกรม']),
(44,'HR','IT: อุปกรณ์และเทคโนโลยี','normal','ack',false,'{"equipment":"opt","location":"opt","files":"opt"}',null,array['ขอความช่วยเหลือในการตั้งค่าอุปกรณ์']),
(45,'ACC','การเงินและเอกสาร','normal','approve',false,'{"amount":"req","customer":"req","qt_no":"opt","vendor":"opt","date":"req","files":"opt"}','ช่อง “วันที่” ให้ใส่วันที่ต้องใช้เงิน',array['ขอเบิกเงินสดซื้อของให้ลูกค้า (จัดซื้อ)']),
(46,'ACC','การเงินและเอกสาร','normal','approve',false,'{"amount":"req","qt_no":"req","customer":"opt","vendor":"opt","date":"req","files":"req"}','แนบสลิปโอนเงินและ QT · ช่อง “วันที่” ให้ใส่วันที่โอน',array['ส่งสลิปโอนเงิน กรณีสำรองจ่ายค่าสินค้าให้ลูกค้า + QT (เซลล์, จัดซื้อ)']),
(47,'ACC','การเงินและเอกสาร','normal','ack',false,'{"doc_no":"opt","vendor":"req","qt_no":"opt","files":"req"}','เช่น ชื่อ-ที่อยู่บริษัทหรือเลขประจำตัวผู้เสียภาษีผิด วันที่ในเอกสารไม่ตรง · บอกว่าผิดตรงไหนและที่ถูกคืออะไร',array['ปัญหาเอกสารและใบกำกับภาษี']),
(48,'ACC','การเงินและเอกสาร','urgent','approve',false,'{"amount":"req","vendor":"req","date":"req","qt_no":"opt","customer":"opt","files":"opt"}','แจ้งล่วงหน้าให้บัญชีเตรียมเงินสดหรือโอนจ่ายซัพพลายเออร์โดยตรง · ช่อง “วันที่” ให้ใส่วันที่ต้องจ่าย',array['แจ้งยอดสั่งซื้อก้อนใหญ่ / เร่งด่วน']),
(49,'MGMT','ขออนุมัติจากผู้บริหาร','normal','approve',false,'{"equipment":"req","amount":"opt","files":"opt"}','บอกอาการหรือโปรแกรมที่ช้า และสิ่งที่อยากให้เพิ่ม เช่น แรม SSD',array['ขออัปเกรดคอมพิวเตอร์']),
(50,'MGMT','ขออนุมัติจากผู้บริหาร','normal','approve',false,'{"amount":"opt","qty":"opt","date":"opt","files":"opt"}',null,array['ขอซื้ออุปกรณ์หรือเครื่องใหม่']),
(51,'MGMT','ขออนุมัติจากผู้บริหาร','normal','approve',false,'{"amount":"req","date":"opt","files":"opt"}',null,array['ขออนุมัติงบประมาณ / ค่าใช้จ่ายพิเศษ']),
(52,'MGMT','ติดต่อผู้บริหาร','general','ack',true,'{"date":"opt","time":"opt"}',null,array['ขอนัดพบ / ขอคำปรึกษาผู้บริหาร']),
(53,'MGMT','ติดต่อผู้บริหาร','general','ack',true,'{"files":"opt"}',null,array['เสนอแนะหรือร้องเรียนถึงผู้บริหารโดยตรง'])
) v(g,team,category,urgency,mode,conf,fields,hint,names), unnest(names) with ordinality u(name,i)
on conflict (code) do nothing;

notify pgrst, 'reload schema';
