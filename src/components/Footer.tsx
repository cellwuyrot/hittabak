import TelegramContact from "@/components/TelegramContact";
import Link from "next/link";
import Image from "next/image";

export default function Footer() {
  return (
    <footer className="bg-bg-dark text-white mt-auto">
      <div className="max-w-7xl mx-auto px-4 py-10">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          {/* Products */}
          <div>
            <h3 className="font-bold mb-4 text-sm">Продукты</h3>
            <ul className="space-y-2 text-xs text-white/70">
              <li><Link href="/catalog/nagrevateli-tabaka" className="hover:text-white transition-colors">Устройства</Link></li>
              <li><Link href="/catalog/stiki-dlya-nagrevatelej" className="hover:text-white transition-colors">Стики</Link></li>
              <li><Link href="/catalog" className="hover:text-white transition-colors">Весь каталог</Link></li>
            </ul>
          </div>

          {/* Useful links */}
          <div>
            <h3 className="font-bold mb-4 text-sm">Полезные ссылки</h3>
            <ul className="space-y-2 text-xs text-white/70">
              <li><Link href="/faq" className="hover:text-white transition-colors">FAQ</Link></li>
              <li><Link href="/referral" className="hover:text-white transition-colors">Программа лояльности</Link></li>
              <li><Link href="/returns" className="hover:text-white transition-colors">Обмен и возврат</Link></li>
              <li><Link href="/contacts" className="hover:text-white transition-colors">Контакты</Link></li>
              <li><Link href="/stores" className="hover:text-white transition-colors">Как мы работаем</Link></li>
              <li><Link href="/news" className="hover:text-white transition-colors">Новости</Link></li>
              <li><Link href="/about" className="hover:text-white transition-colors">О нас</Link></li>
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h3 className="font-bold mb-4 text-sm">Юридическая информация</h3>
            <ul className="space-y-2 text-xs text-white/70">
              <li><Link href="/privacy" className="hover:text-white transition-colors">Политика конфиденциальности</Link></li>
              <li><Link href="/cookies" className="hover:text-white transition-colors">Cookie-политика</Link></li>
              <li><Link href="/terms" className="hover:text-white transition-colors">Пользовательское соглашение</Link></li>
            </ul>
          </div>

          {/* Contacts & Social */}
          <div>
            <h3 className="font-bold mb-4 text-sm">Контакты</h3>
            <div className="flex items-center gap-3 mb-3">
              <TelegramContact className="text-xs text-white/70 hover:text-white" />
            </div>
            <Link href="/contacts#newsletter" className="text-xs text-white/70 hover:text-white">Подписаться на новости</Link>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/10 mt-8 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Image src="/logo.png" alt="hittabak" width={24} height={24} className="rounded opacity-70" />
            <p className="text-xs text-white/50">&copy; {new Date().getFullYear()} hittabak. Все права защищены.</p>
          </div>
          <p className="text-[10px] text-white/30 max-w-xl text-center sm:text-right">
            Данный сайт содержит информацию о продукции, предназначенной для совершеннолетних пользователей.
            Продукция не является безрисковой и содержит никотин, вызывающий зависимость.
          </p>
        </div>
      </div>
    </footer>
  );
}
