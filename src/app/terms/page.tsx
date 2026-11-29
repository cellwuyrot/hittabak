import Header from "@/components/Header";
import Footer from "@/components/Footer";
import type { Metadata } from "next";
import { getSellerProfile } from "@/lib/sellerProfile";

export const metadata: Metadata = {
  title: "Пользовательское соглашение — hittabak",
  description: "Пользовательское соглашение сайта hittabak. Условия продажи табачных изделий и аксессуаров.",
  alternates: { canonical: "https://hittabak.ru/terms" },
  openGraph: {
    title: "Пользовательское соглашение — hittabak",
    description: "Пользовательское соглашение сайта hittabak. Условия продажи табачных изделий и аксессуаров.",
    locale: "ru_RU",
    type: "website",
    url: "https://hittabak.ru/terms",
  },
};

export const dynamic = "force-dynamic";

export default async function TermsPage() {
  const seller = await getSellerProfile();
  const legalEntityName = seller.sellerName;
  if (!legalEntityName) return <><Header /><main className="p-8"><p>Сведения о продавце не заполнены. Владелец сайта может добавить их в админ-панели в разделе «Данные продавца».</p></main><Footer /></>;
  return (
    <>
      <Header />
      <main className="flex-1 pb-16 lg:pb-0">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <h1 className="font-heading text-3xl font-extrabold text-text-dark mb-6">Пользовательское соглашение</h1>

          <div className="prose max-w-none text-text-gray space-y-6">
            <section>
              <h2 className="text-lg font-bold text-text-dark">1. Общие положения</h2>
              <p className="text-sm leading-relaxed">
                Настоящее Пользовательское соглашение (далее — Соглашение) регулирует отношения между {legalEntityName} (далее — Продавец, Сайт) и пользователями Сайта (далее — Покупатель, Пользователь). Используя Сайт, вы подтверждаете своё согласие с условиями настоящего Соглашения в полном объёме.
              </p>
              <p className="text-sm leading-relaxed mt-2">
                Продавец оставляет за собой право в любое время изменять условия настоящего Соглашения в одностороннем порядке. Изменения вступают в силу с момента публикации на Сайте.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">Сведения о продавце</h2>
              <div className="text-sm leading-relaxed space-y-1">
                <p>{legalEntityName}</p>
                {seller.sellerInn && <p>ИНН: {seller.sellerInn}</p>}
                {seller.sellerOgrn && <p>ОГРН/ОГРНИП: {seller.sellerOgrn}</p>}
                {seller.sellerKpp && <p>КПП: {seller.sellerKpp}</p>}
                {seller.sellerLegalAddress && <p>Юридический адрес: {seller.sellerLegalAddress}</p>}
                {seller.sellerPostalAddress && <p>Почтовый адрес: {seller.sellerPostalAddress}</p>}
                {seller.sellerEmail && <p>Email: <a className="text-primary hover:underline" href={`mailto:${seller.sellerEmail}`}>{seller.sellerEmail}</a></p>}
                {seller.sellerPhone && <p>Телефон: <a className="text-primary hover:underline" href={`tel:${seller.sellerPhone.replace(/[^+\d]/g, "")}`}>{seller.sellerPhone}</a></p>}
                {seller.sellerWorkingHours && <p>Часы работы: {seller.sellerWorkingHours}</p>}
              </div>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">2. Возрастные ограничения</h2>
              <p className="text-sm leading-relaxed">
                Сайт предназначен исключительно для лиц, достигших 18-летнего возраста. Используя Сайт, вы подтверждаете, что вам исполнилось 18 лет. Продавец не осуществляет продажу табачных изделий и устройств нагревания табака несовершеннолетним лицам в соответствии с Федеральным законом от 23.02.2013 № 15-ФЗ «Об охране здоровья граждан от воздействия окружающего табачного дыма, последствий потребления табака или потребления никотинсодержащей продукции».
              </p>
              <p className="text-sm leading-relaxed mt-2">
                При получении заказа Покупатель обязан предъявить документ, удостоверяющий личность, подтверждающий достижение возраста 18 лет. В случае отказа от предъявления такого документа Продавец вправе отказать в передаче товара.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">3. Предмет соглашения</h2>
              <p className="text-sm leading-relaxed">
                Продавец осуществляет розничную продажу следующих категорий товаров:
              </p>
              <ul className="text-sm leading-relaxed mt-2 list-disc pl-5 space-y-1">
                <li>Устройства нагревания табака (IQOS, Glo, lil SOLID, MOK, TEO и другие)</li>
                <li>Стики и расходные материалы для устройств нагревания табака (Terea, Neo Demi, Ashima, COO, Kent sticks и другие)</li>
                <li>Аксессуары к устройствам нагревания табака (чехлы, зарядные устройства, щётки для чистки и иные принадлежности)</li>
                <li>Запасные части и комплектующие к устройствам</li>
              </ul>
              <p className="text-sm leading-relaxed mt-2">
                Вся продукция, представленная на Сайте, является оригинальной и поставляется от официальных производителей и авторизованных дистрибьюторов. Продавец является официальным реселлером представленных брендов.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">4. Оформление и обработка заказа</h2>
              <p className="text-sm leading-relaxed">
                Заказ оформляется Покупателем через Сайт путём добавления товаров в корзину и заполнения формы оформления заказа. После оформления заказа Покупатель получает подтверждение на указанный адрес электронной почты или по телефону.
              </p>
              <p className="text-sm leading-relaxed mt-2">
                Продавец оставляет за собой право отказать в исполнении заказа в следующих случаях:
              </p>
              <ul className="text-sm leading-relaxed mt-2 list-disc pl-5 space-y-1">
                <li>Покупатель не достиг 18-летнего возраста</li>
                <li>Указанные Покупателем данные являются недостоверными</li>
                <li>Товар отсутствует на складе</li>
                <li>Возникли обстоятельства непреодолимой силы</li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">5. Цены и порядок оплаты</h2>
              <p className="text-sm leading-relaxed">
                Цены на товары указаны в рублях Российской Федерации и включают все применимые налоги. Продавец оставляет за собой право изменять цены на товары в одностороннем порядке. Цена товара фиксируется на момент оформления заказа.
              </p>
              <p className="text-sm leading-relaxed mt-2">
                Оплата осуществляется способами, указанными на Сайте: банковской картой онлайн, наличными при получении или иными доступными способами.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">6. Доставка товара</h2>
              <p className="text-sm leading-relaxed">
                Доставка осуществляется по территории Российской Федерации способами и в сроки, указанные при оформлении заказа. Стоимость доставки рассчитывается автоматически в зависимости от адреса доставки, веса и габаритов заказа. Риск случайной гибели или повреждения товара переходит к Покупателю с момента передачи товара курьером или в пункте выдачи.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">7. Обмен и возврат</h2>
              <p className="text-sm leading-relaxed">
                Обмен и возврат товаров осуществляется в соответствии с Законом РФ от 07.02.1992 № 2300-1 «О защите прав потребителей» и Постановлением Правительства РФ от 31.12.2020 № 2463.
              </p>
              <p className="text-sm leading-relaxed mt-2">
                <strong>Обратите внимание:</strong> табачная продукция (стики, табачные изделия) является продовольственным товаром надлежащего качества и обмену/возврату не подлежит. Устройства нагревания табака могут быть возвращены или обменены в течение 14 дней с момента получения при сохранении товарного вида, потребительских свойств и комплектности.
              </p>
              <p className="text-sm leading-relaxed mt-2">
                Товар ненадлежащего качества может быть возвращён в течение гарантийного срока, установленного производителем.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">8. Гарантийные обязательства</h2>
              <p className="text-sm leading-relaxed">
                На устройства нагревания табака распространяется гарантия производителя. Гарантийный срок и условия определяются в соответствии с гарантийной документацией, прилагаемой к товару. Гарантия не распространяется на повреждения, вызванные нарушением правил эксплуатации, механическими повреждениями, попаданием влаги или несанкционированным ремонтом.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">9. Ограничения рекламы и продвижения</h2>
              <p className="text-sm leading-relaxed">
                В соответствии с Федеральным законом от 13.03.2006 № 38-ФЗ «О рекламе» и Федеральным законом от 23.02.2013 № 15-ФЗ, Продавец не осуществляет рекламу табачных изделий и устройств нагревания табака. Информация на Сайте носит исключительно справочный характер и предназначена для совершеннолетних пользователей, самостоятельно посетивших Сайт с целью приобретения продукции.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">10. Интеллектуальная собственность</h2>
              <p className="text-sm leading-relaxed">
                Все материалы, размещённые на Сайте, включая тексты, изображения, дизайн, логотипы и программное обеспечение, являются интеллектуальной собственностью hittabak или используются с разрешения правообладателей и защищены законодательством Российской Федерации об интеллектуальной собственности.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">11. Персональные данные</h2>
              <p className="text-sm leading-relaxed">
                Обработка персональных данных Покупателя осуществляется в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных» и Политикой конфиденциальности, опубликованной на Сайте. Оформляя заказ, Покупатель даёт согласие на обработку своих персональных данных.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">12. Ответственность</h2>
              <p className="text-sm leading-relaxed">
                Администрация Сайта не несёт ответственности за возможные убытки, связанные с использованием информации, размещённой на Сайте. Продавец не несёт ответственности за вред здоровью, причинённый употреблением табачных изделий. Курение и использование устройств нагревания табака вредит вашему здоровью.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">13. Разрешение споров</h2>
              <p className="text-sm leading-relaxed">
                Все споры и разногласия, возникающие между Продавцом и Покупателем, решаются путём переговоров. В случае невозможности урегулирования спора в досудебном порядке, он подлежит рассмотрению в суде в соответствии с действующим законодательством Российской Федерации.
              </p>
            </section>

            <div className="bg-bg-beige rounded-xl p-4 mt-8">
              <p className="text-xs text-text-gray">
                <strong>Предупреждение:</strong> Курение и использование устройств нагревания табака вредит вашему здоровью. Продажа табачных изделий и никотинсодержащей продукции лицам младше 18 лет запрещена. Данный сайт предназначен исключительно для совершеннолетних пользователей.
              </p>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
