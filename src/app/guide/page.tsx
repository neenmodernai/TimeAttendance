// src/app/guide/page.tsx
import Link from "next/link";
import { appUrl } from "@/lib/mail";

export const metadata = { title: "วิธีเปิดแจ้งเตือน LINE และ Kaneo" };
const kaneo = () => (process.env.KANEO_URL ?? "").replace(/\/+$/, "").replace(/\/api$/, "");
const Steps = ({ items }: { items: React.ReactNode[] }) => (
  <ol className="list-decimal space-y-2 pl-5 marker:font-bold marker:text-indigo-600">{items.map((x, i) => <li key={i} className="pl-1">{x}</li>)}</ol>
);
const Card = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-4 space-y-3 rounded-2xl bg-white p-5 text-[15px] leading-relaxed shadow-sm"><h2 className="text-lg font-bold">{title}</h2>{children}</section>
);

/** Public how-to page (no login, no company data) so HR can share one link with everyone. */
export default function Guide() {
  const server = kaneo() || "ที่อยู่เว็บ Kaneo ของบริษัท (ถาม HR)";
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <Link href="/" className="text-sm font-semibold text-indigo-700">← หน้าลงเวลา</Link>
      <h1 className="text-2xl font-bold">วิธีเปิดแจ้งเตือน</h1>
      <nav className="flex flex-wrap gap-2 text-sm font-semibold">
        {[["line", "LINE (ทุกคน)"], ["kaneo", "Kaneo: ตั้งค่าครั้งแรก"], ["android", "Android"], ["iphone", "iPhone"], ["fix", "ไม่มีเสียงเตือน"]].map(([h, t]) => <a key={h} href={`#${h}`} className="rounded-full bg-white px-4 py-2 text-indigo-700 shadow-sm">{t}</a>)}
      </nav>

      <Card id="line" title="LINE: เตือนลงเวลาและผลคำขอ">
        <p>ใช้ได้ทั้ง Android และ iPhone ทำครั้งเดียว</p>
        <Steps items={[
          <>เปิดแอปลงเวลา <span className="break-all">{appUrl()}</span> แล้วเข้าสู่ระบบด้วยชื่อและ PIN</>,
          <>กดแท็บ <b>คำขอ</b> เลื่อนลงไปที่ “การแจ้งเตือนของฉัน” แล้วกด <b>เชื่อม LINE เพื่อรับแจ้งเตือน</b></>,
          <>กด <b>1. เพิ่มเพื่อน</b> บัญชี LINE ของบริษัท</>,
          <>กลับมาที่แอป กด <b>2. เปิดแชทแล้วกดส่งรหัส</b> แล้วกดส่งข้อความที่ขึ้นมาให้</>,
          <>เมื่อ LINE ตอบว่า “เชื่อมบัญชีเรียบร้อย” ถือว่าเสร็จ</>,
        ]} />
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">เพิ่มเพื่อนอย่างเดียวยังไม่ได้รับแจ้งเตือนลงเวลา ต้องส่งรหัสด้วย และห้ามส่งรหัสของตัวเองให้คนอื่น</p>
      </Card>

      <Card id="kaneo" title="Kaneo: เลือกวิธีรับแจ้งเตือน">
        <p>เลือกได้ 2 วิธี ใช้พร้อมกันได้</p>
        <ul className="space-y-2">
          <li><b>แอป Kaneo</b> ติดตั้งง่าย แต่แอปตรวจงานใหม่เป็นรอบ Android ประมาณทุก 15 นาที ส่วน iPhone ระบบเป็นผู้เลือกเวลา จึงอาจช้ากว่านั้น</li>
          <li><b>แอป ntfy</b> (แนะนำถ้าต้องการรู้ทันที) เป็นแอปฟรีที่รับข้อความจาก Kaneo แล้วเด้งเตือนทันที</li>
        </ul>
        <h3 className="pt-2 font-bold">ตั้งค่า ntfy ใน Kaneo (ทำครั้งเดียว ใช้ได้ทั้ง Android และ iPhone)</h3>
        <Steps items={[
          <>คิดชื่อหัวข้อ (topic) ที่คนอื่นเดาไม่ได้ เช่น <code className="rounded bg-slate-100 px-1">neen-</code> ตามด้วยตัวอักษรและตัวเลขสุ่มอย่างน้อย 12 ตัว ใครรู้ชื่อนี้จะอ่านแจ้งเตือนของคุณได้ จึงห้ามบอกคนอื่น</>,
          <>เปิดเว็บ Kaneo <span className="break-all">{server}</span> ในเบราว์เซอร์แล้วเข้าสู่ระบบ</>,
          <>ไปที่ <b>Settings → Account → Notifications</b></>,
          <>หัวข้อ <b>ntfy</b> ใส่ Server URL เป็น <code className="rounded bg-slate-100 px-1">https://ntfy.sh</code> และใส่ชื่อหัวข้อในช่อง Topic (อย่าต่อชื่อหัวข้อท้าย URL)</>,
          <>เปิดสวิตช์ของช่องทางนี้ แล้วกด <b>Connect ntfy</b></>,
          <>เพิ่มกฎของ workspace (workspace rule) เปิดใช้งาน ntfy เลือกโปรเจกต์ที่ต้องการรับ แล้วกดบันทึก ถ้าไม่มีกฎนี้จะไม่มีแจ้งเตือน</>,
        ]} />
      </Card>

      <Card id="android" title="Android">
        <h3 className="font-bold">รับทันทีด้วย ntfy</h3>
        <Steps items={[
          <>ติดตั้งแอป <b>ntfy</b> จาก Google Play</>,
          <>เปิดแอป กดอนุญาตการแจ้งเตือน (Allow)</>,
          <>กดปุ่ม <b>+</b> ใส่ชื่อหัวข้อเดียวกับที่ตั้งใน Kaneo แล้วกด <b>Subscribe</b></>,
          <>ให้เพื่อนร่วมงานมอบหมายงานใน Kaneo ให้คุณ 1 งาน เพื่อทดสอบ</>,
        ]} />
        <h3 className="pt-2 font-bold">แอป Kaneo</h3>
        <Steps items={[
          <>ติดตั้งแอป Kaneo แล้วเปิด</>, <>ใส่ที่อยู่เซิร์ฟเวอร์ <span className="break-all">{server}</span> แล้วเข้าสู่ระบบด้วยบัญชี Kaneo</>,
          <>ไปที่ <b>Account</b> เปิดการแจ้งเตือน และกดอนุญาตเมื่อโทรศัพท์ถาม</>,
          <>ตั้งค่าแบตเตอรี่ของแอปเป็น <b>ไม่จำกัด (Unrestricted)</b> ที่ ตั้งค่า → แอป → Kaneo → แบตเตอรี่</>,
        ]} />
      </Card>

      <Card id="iphone" title="iPhone">
        <h3 className="font-bold">รับทันทีด้วย ntfy</h3>
        <Steps items={[
          <>ติดตั้งแอป <b>ntfy</b> จาก App Store</>,
          <>เปิดแอป กด <b>อนุญาต</b> เมื่อถามเรื่องการแจ้งเตือน</>,
          <>กดปุ่ม <b>+</b> มุมขวาบน ใส่ชื่อหัวข้อเดียวกับที่ตั้งใน Kaneo แล้วกด <b>Subscribe</b></>,
          <>ให้เพื่อนร่วมงานมอบหมายงานใน Kaneo ให้คุณ 1 งาน เพื่อทดสอบ</>,
        ]} />
        <h3 className="pt-2 font-bold">แอป Kaneo</h3>
        <Steps items={[
          <>ค้นหา <b>Kaneo</b> ใน App Store ถ้าไม่พบ ให้ใช้ ntfy ด้านบน และเปิด Kaneo ผ่าน Safari</>,
          <>ใส่ที่อยู่เซิร์ฟเวอร์ <span className="break-all">{server}</span> แล้วเข้าสู่ระบบ</>,
          <>ไปที่ <b>Account</b> เปิดการแจ้งเตือน แล้วกดอนุญาต</>,
          <>เปิด <b>การตั้งค่า → ทั่วไป → ดึงข้อมูลใหม่อยู่เบื้องหลัง</b> และเปิดให้แอป Kaneo</>,
        ]} />
      </Card>

      <Card id="fix" title="ถ้าไม่มีแจ้งเตือน">
        <ul className="list-disc space-y-2 pl-5">
          <li>LINE: ตรวจว่าไม่ได้ปิดเสียงหรือบล็อกบัญชีบริษัท และในแท็บคำขอขึ้นว่า “เชื่อม LINE แล้ว”</li>
          <li>ตรวจว่าโทรศัพท์ไม่ได้อยู่ในโหมดห้ามรบกวน (Do Not Disturb / โฟกัส)</li>
          <li>ntfy: ชื่อหัวข้อในแอปต้องตรงกับใน Kaneo ทุกตัวอักษร รวมตัวพิมพ์เล็กใหญ่</li>
          <li>Kaneo: ตรวจว่ากฎของ workspace เปิดอยู่และเลือกโปรเจกต์ที่ถูกต้อง</li>
          <li>ยังไม่ได้ ให้ส่งคำขอ “สอบถามการใช้งานระบบ Kaneo” ในแท็บคำขอ</li>
        </ul>
      </Card>
    </main>
  );
}
