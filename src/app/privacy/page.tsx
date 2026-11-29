import Header from "@/components/Header";
import Footer from "@/components/Footer";
import type { Metadata } from "next";
import { getSellerProfile } from "@/lib/sellerProfile";

export const metadata: Metadata = {
  title: "Политика обработки персональных данных — hittabak",
  description: "Политика обработки персональных данных hittabak. Порядок сбора, хранения и защиты персональных данных пользователей сайта hittabak.ru",
  alternates: { canonical: "https://hittabak.ru/privacy" },
};

export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const seller = await getSellerProfile();
  const legalEntityName = seller.operatorName;
  const supportEmail = seller.sellerSupportEmail || seller.sellerEmail;
  const supportPhone = seller.sellerSupportPhone || seller.sellerPhone;
  const phoneHref = supportPhone.replace(/[^+\d]/g, "");
  if (!legalEntityName) return <><Header /><main className="p-8"><p>Сведения об операторе персональных данных не заполнены. Владелец сайта может добавить их в админ-панели в разделе «Данные продавца».</p></main><Footer /></>;
  return (
    <>
      <Header />
      <main className="flex-1 bg-bg-light">
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-6 sm:py-8">
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-text-dark mb-6">Политика обработки персональных данных</h1>

          <div className="bg-bg-white rounded-xl border border-border p-5 sm:p-8 space-y-6 text-sm text-text-gray leading-relaxed">
            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">1. Общие положения</h2>
              <p>1.1. Настоящая Политика оператора в отношении обработки персональных данных (далее — Политика) разработана в соответствии с требованиями Федерального закона от 27.07.2006 № 152-ФЗ «О персональных данных».</p>
              <p className="mt-2">1.2. Оператор: {legalEntityName} (далее — Оператор).</p>
              <p className="mt-2">1.3. Сайт Оператора: hittabak.ru (далее — Сайт).</p>
              <p className="mt-2">1.4. Настоящая Политика определяет порядок обработки персональных данных и меры по обеспечению безопасности персональных данных Пользователей Сайта.</p>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">2. Состав обрабатываемых персональных данных</h2>
              <p>Оператор вправе обрабатывать следующие данные Пользователя:</p>
              <ul className="list-disc ml-5 space-y-1 mt-2">
                <li>Фамилия, Имя, Отчество;</li>
                <li>Номер контактного телефона;</li>
                <li>Адрес электронной почты (email);</li>
                <li>Адрес доставки (город, улица, дом, квартира);</li>
                <li>Сведения о геолокации (автоматически собираемые при доступе к Сайту);</li>
                <li>Данные об IP-адресе, типе браузера, операционной системе и информация из файлов cookies.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">3. Цели обработки персональных данных</h2>
              <p>Персональные данные Пользователя обрабатываются в следующих целях:</p>
              <ul className="list-disc ml-5 space-y-1 mt-2">
                <li>3.1. Идентификация Пользователя для оформления заказа и (или) заключения договора купли-продажи дистанционным способом.</li>
                <li>3.2. Обеспечение доставки товара силами Оператора или привлеченных курьерских служб.</li>
                <li>3.3. Установление обратной связи, включая направление уведомлений о статусе заказа, обработку запросов и заявок.</li>
                <li>3.4. Подтверждение достоверности и полноты предоставленных данных.</li>
                <li>3.5. Улучшение качества работы Сайта, удобства его использования и разработка новых сервисов на основе анализа пользовательского опыта.</li>
                <li>3.6. Направление маркетинговых и рекламных материалов (рассылок) при условии получения отдельного согласия Пользователя.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">4. Правовые основания обработки</h2>
              <p>Оператор обрабатывает данные на основании:</p>
              <ul className="list-disc ml-5 space-y-1 mt-2">
                <li>Согласия Пользователя (выражается путём нажатия на соответствующие кнопки на Сайте или отметки чекбоксов);</li>
                <li>Договора оферты, стороной которого является Пользователь;</li>
                <li>Требований законодательства РФ.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">5. Порядок и условия обработки (Передача третьим лицам)</h2>
              <p>5.1. Обработка персональных данных осуществляется с использованием средств автоматизации.</p>
              <p className="mt-2">5.2. Оператор вправе передавать персональные данные третьим лицам исключительно для реализации целей, указанных в п. 3:</p>
              <ul className="list-disc ml-5 space-y-1 mt-2">
                <li>Курьерским и транспортным службам (для организации доставки товара);</li>
                <li>Платежным агрегаторам и банкам (для проведения транзакций по оплате заказа).</li>
              </ul>
              <p className="mt-2">5.3. Оператор принимает необходимые правовые, организационные и технические меры для защиты данных от неправомерного доступа.</p>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">6. Геолокация и Cookies</h2>
              <p>6.1. Сайт использует файлы cookies для персонализации сервисов и анализа трафика. Пользователь может отключить cookies в настройках своего браузера.</p>
              <p className="mt-2">6.2. Данные о геолокации используются для автоматического определения города доставки и расчёта стоимости логистики.</p>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">7. Хранение и уничтожение данных</h2>
              <p>7.1. Персональные данные хранятся на территории Российской Федерации.</p>
              <p className="mt-2">7.2. Обработка осуществляется до достижения целей обработки или до момента отзыва согласия Пользователем.</p>
              <p className="mt-2">7.3. При отзыве согласия или достижении целей Оператор обязуется уничтожить данные (или обеспечить их уничтожение третьими лицами) в срок, не превышающий 30 дней.</p>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">8. Права пользователя</h2>
              <p>Пользователь имеет право:</p>
              <ul className="list-disc ml-5 space-y-1 mt-2">
                <li>Получать информацию, касающуюся обработки его данных;</li>
                <li>Требовать уточнения, блокирования или уничтожения данных в случае их неполноты или неточности;</li>
                <li>Отозвать согласие на обработку персональных данных, направив обращение по контактам, указанным в разделе «Контактная информация».</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">9. Заключительные положения</h2>
              <p>9.1. Политика действует бессрочно до замены её новой версией.</p>
              <p className="mt-2">9.2. Оператор имеет право вносить изменения в Политику в одностороннем порядке. Новая редакция вступает в силу с момента её размещения на Сайте.</p>
            </section>

            <section>
              <h2 className="text-base font-bold text-text-dark mb-2">Контактная информация</h2>
              <p>По вопросам обработки персональных данных обращайтесь:</p>
              {supportPhone && <p className="mt-2">Телефон: <a href={`tel:${phoneHref}`} className="text-primary hover:underline">{supportPhone}</a></p>}
              {supportEmail && <p>Email: <a href={`mailto:${supportEmail}`} className="text-primary hover:underline">{supportEmail}</a></p>}
              {seller.sellerLegalAddress && <p className="mt-2">Адрес: {seller.sellerLegalAddress}</p>}
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
