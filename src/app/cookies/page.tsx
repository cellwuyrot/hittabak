import Header from "@/components/Header";
import Footer from "@/components/Footer";
import type { Metadata } from "next";
import { getSellerProfile } from "@/lib/sellerProfile";

export const metadata: Metadata = {
  title: "Cookie-политика — hittabak",
  description: "Информация о cookie-файлах, локальном хранилище браузера и аналитических технологиях сайта hittabak.ru.",
  alternates: { canonical: "https://hittabak.ru/cookies" },
};

export const dynamic = "force-dynamic";

export default async function CookiesPage() {
  const seller = await getSellerProfile();
  const contactEmail = seller.sellerSupportEmail || seller.sellerEmail || "info@hittabak.ru";

  return (
    <>
      <Header />
      <main className="flex-1 pb-16 lg:pb-0 bg-bg-light">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-text-dark mb-2">Cookie-политика</h1>
          <p className="text-xs text-text-gray mb-6">Редакция от 30 ноября 2026 года</p>

          <div className="bg-bg-white rounded-xl border border-border p-5 sm:p-8 prose max-w-none text-text-gray space-y-6">
            <section>
              <h2 className="text-lg font-bold text-text-dark">1. Общие сведения</h2>
              <p className="text-sm leading-relaxed">Настоящая Cookie-политика объясняет, какие cookie-файлы и аналогичные технологии используются на сайте hittabak.ru, для чего они нужны и как Пользователь может управлять ими. Политика является частью документов Сайта и применяется совместно с <a className="text-primary hover:underline" href="/privacy">Политикой обработки персональных данных</a>.</p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">2. Что такое cookie и локальное хранилище</h2>
              <p className="text-sm leading-relaxed">Cookie — небольшой набор данных, который сайт сохраняет в браузере Пользователя и получает при последующих обращениях. Cookie могут быть сессионными или сохраняться на установленный срок. Локальное хранилище (localStorage) — отдельный механизм браузера; технически это не cookie, но он также позволяет сохранять настройки и данные между посещениями.</p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">3. Cookie-файлы, используемые Сайтом</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border text-left">
                      <th className="py-2 pr-3 font-semibold text-text-dark">Имя / группа</th>
                      <th className="py-2 pr-3 font-semibold text-text-dark">Назначение</th>
                      <th className="py-2 font-semibold text-text-dark">Срок</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-border align-top">
                      <td className="py-2 pr-3 font-mono">age_verified</td>
                      <td className="py-2 pr-3">Запоминает, что Пользователь прошёл экран подтверждения возраста. Самостоятельно введённая дата рождения не передаётся и не сохраняется Сайтом.</td>
                      <td className="py-2">30 дней</td>
                    </tr>
                    <tr className="border-b border-border align-top">
                      <td className="py-2 pr-3 font-mono">_vid</td>
                      <td className="py-2 pr-3">Случайный идентификатор посетителя для подсчёта просмотров страниц и повторных посещений в собственной статистике Сайта.</td>
                      <td className="py-2">365 дней</td>
                    </tr>
                    <tr className="border-b border-border align-top">
                      <td className="py-2 pr-3">Google Analytics</td>
                      <td className="py-2 pr-3">Может использовать собственные идентификаторы и технические cookie для аналитики, только если идентификатор Google Analytics задан в настройках окружения Сайта.</td>
                      <td className="py-2">По правилам сервиса и настройкам счётчика</td>
                    </tr>
                    <tr className="border-b border-border align-top">
                      <td className="py-2 pr-3">Яндекс Метрика</td>
                      <td className="py-2 pr-3">При включённом счётчике сторонний аналитический сервис может сохранять собственные идентификаторы и технические cookie для статистики, карты кликов и анализа взаимодействия с сайтом.</td>
                      <td className="py-2">По правилам сервиса и настройкам счётчика</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-sm leading-relaxed mt-3">Список и сроки сторонних cookie могут меняться в зависимости от конфигурации аналитического счётчика и правил его поставщика. Сайт не устанавливает вручную собственные cookie Яндекс Метрики.</p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">4. Локальное хранилище браузера</h2>
              <p className="text-sm leading-relaxed">Для работы пользовательских функций Сайт может сохранять в localStorage:</p>
              <ul className="text-sm space-y-1 list-disc pl-5">
                <li>содержимое корзины;</li>
                <li>избранные товары и список сравнения;</li>
                <li>недавно просмотренные товары и просмотренные категории;</li>
                <li>выбранный город и пользовательские настройки;</li>
                <li>настройки уведомлений о наличии товара;</li>
                <li>токен авторизации личного кабинета и, в закрытом административном разделе, токен доступа администратора.</li>
              </ul>
              <p className="text-sm leading-relaxed mt-2">Кроме того, Сайт использует sessionStorage для временного запоминания показа отдельных интерфейсных элементов в пределах текущей вкладки/сеанса. Удаление данных сайта в настройках браузера может очистить эти сведения, удалить локальную корзину и завершить авторизацию на устройстве.</p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">5. Аналитические технологии</h2>
              <p className="text-sm leading-relaxed">На Сайте предусмотрена интеграция с Яндекс Метрикой. При включённом счётчике могут обрабатываться сведения о посещённых страницах и действиях на них, а также технические характеристики браузера и устройства. В настройках счётчика предусмотрены функции Вебвизора и карты кликов. Кроме того, собственный счётчик Сайта фиксирует адрес страницы, дату и время просмотра и случайный идентификатор посетителя.</p>
              <p className="text-sm leading-relaxed mt-2">Конфигурация Сайта также технически предусматривает возможность включения Google Analytics, однако этот сервис загружается только при наличии соответствующего идентификатора в настройках окружения. Если он не включён, Сайт не загружает его скрипты.</p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">6. Как управлять cookie</h2>
              <p className="text-sm leading-relaxed">Пользователь может удалить сохранённые cookie и данные сайта, запретить их сохранение или ограничить работу сторонних трекеров в настройках браузера. Настройки обычно доступны в разделах «Конфиденциальность», «Безопасность» или «Данные сайтов».</p>
              <p className="text-sm leading-relaxed mt-2">Блокировка необходимых cookie или локального хранилища может повлиять на подтверждение возраста, авторизацию, корзину, избранное и другие функции. Блокировка аналитики может привести к тому, что статистика посещений будет неполной.</p>
              <p className="text-sm leading-relaxed mt-2">В текущей версии Сайта отдельная панель выбора категорий cookie не предусмотрена. Управление сохранением и удалением данных выполняется через браузер. Согласие на обработку персональных данных, если оно необходимо для конкретной цели, оформляется отдельно и не заменяется принятием настоящей Политики.</p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-text-dark">7. Изменение Политики и контакты</h2>
              <p className="text-sm leading-relaxed">Оператор может обновлять настоящую Политику при изменении функций Сайта, состава используемых технологий или требований законодательства. Актуальная версия размещается по адресу <a className="text-primary hover:underline" href="https://hittabak.ru/cookies">https://hittabak.ru/cookies</a>.</p>
              <p className="text-sm leading-relaxed mt-2">По вопросам обработки данных и использования cookie обращайтесь по адресу <a className="text-primary hover:underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
