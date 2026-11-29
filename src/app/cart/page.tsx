"use client";

import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, startTransition } from "react";
import { showToast } from "@/components/Toast";
import { getCart, updateCartItem, removeFromCart } from "@/lib/localCart";

interface CartProduct {
  id: string;
  name: string;
  price: number;
  image: string;
  categoryId?: string;
  brand?: string;
  packSize?: number | null;
}

interface CartItemDisplay {
  productId: string;
  quantity: number;
  isPack: boolean;
  product: CartProduct;
}

interface RecommendedProduct {
  id: string;
  name: string;
  slug: string;
  price: number;
  oldPrice?: number | null;
  image: string;
  inStock: number;
  category: { slug: string; name: string };
}

export default function CartPage() {
  const [items, setItems] = useState<CartItemDisplay[]>([]);
  const [loading, setLoading] = useState(true);
  const [recommendations, setRecommendations] = useState<RecommendedProduct[]>([]);
  const [promoCode, setPromoCode] = useState("");
  const [promoDiscount, setPromoDiscount] = useState<{ code: string; discountType: string; discountValue: number } | null>(null);
  const [promoError, setPromoError] = useState("");

  const loadCart = async () => {
    const cartItems = getCart();
    if (cartItems.length === 0) {
      startTransition(() => { setItems([]); setLoading(false); });
      return;
    }
    const ids = [...new Set(cartItems.map((i) => i.productId))];
    try {
      const res = await fetch(`/api/products?ids=${ids.join(",")}`);
      const products: CartProduct[] = res.ok ? await res.json() : [];
      const productMap = new Map(products.map((p) => [p.id, p]));
      const displayItems: CartItemDisplay[] = cartItems
        .map((ci) => {
          const product = productMap.get(ci.productId);
          if (!product) return null;
          return { productId: ci.productId, quantity: ci.quantity, isPack: ci.isPack, product };
        })
        .filter((x): x is CartItemDisplay => x !== null);
      startTransition(() => { setItems(displayItems); setLoading(false); });
    } catch {
      startTransition(() => setLoading(false));
    }
  };

  useEffect(() => { loadCart(); }, []);

  useEffect(() => {
    const handler = () => loadCart();
    window.addEventListener("cart-updated", handler);
    return () => window.removeEventListener("cart-updated", handler);
  }, []);

  useEffect(() => {
    if (items.length === 0) return;
    const categoryIds = [...new Set(items.map((i) => i.product.categoryId).filter(Boolean))];
    const excludeIds = items.map((i) => i.productId);
    const params = new URLSearchParams();
    params.set("recommend", "cart");
    if (categoryIds.length > 0) params.set("categories", categoryIds.join(","));
    params.set("exclude", excludeIds.join(","));
    params.set("limit", "4");

    fetch(`/api/products/recommend?${params}`)
      .then((r) => r.ok ? r.json() : [])
      .then((data) => startTransition(() => setRecommendations(Array.isArray(data) ? data : data ? [data] : [])))
      .catch(() => {});
  }, [items]);

  const updateQty = (productId: string, quantity: number, isPack: boolean) => {
    updateCartItem(productId, quantity, isPack);
    if (quantity < 1) {
      setItems((prev) => prev.filter((i) => !(i.productId === productId && i.isPack === isPack)));
    } else {
      setItems((prev) => prev.map((i) => (i.productId === productId && i.isPack === isPack) ? { ...i, quantity } : i));
    }
  };

  const removeItem = (productId: string, isPack: boolean) => {
    removeFromCart(productId, isPack);
    setItems((prev) => prev.filter((i) => !(i.productId === productId && i.isPack === isPack)));
  };

  const getItemPrice = (item: CartItemDisplay) => {
    const unitPrice = item.product.price;
    if (item.isPack) return Math.round(unitPrice * item.quantity * 0.9);
    return unitPrice * item.quantity;
  };

  const subtotal = items.reduce((sum, item) => sum + getItemPrice(item), 0);
  const packDiscount = items.filter(i => i.isPack).reduce((sum, item) => sum + Math.round(item.product.price * item.quantity * 0.1), 0);
  const discountAmount = promoDiscount
    ? promoDiscount.discountType === "percent"
      ? Math.round(subtotal * promoDiscount.discountValue / 100)
      : promoDiscount.discountValue
    : 0;
  const total = Math.max(0, subtotal - discountAmount);

  const applyPromo = async () => {
    setPromoError("");
    if (!promoCode.trim()) return;
    try {
      const res = await fetch("/api/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: promoCode.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.valid) {
        setPromoDiscount({ code: data.code, discountType: data.discountType, discountValue: data.discountValue });
        showToast("Промокод применён!");
      } else {
        setPromoError(data.error || "Недействительный промокод");
        setPromoDiscount(null);
      }
    } catch {
      setPromoError("Ошибка проверки промокода");
    }
  };

  return (
    <>
      <Header />
      <main className="flex-1 bg-bg-light">
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-6 sm:py-8">
          <h1 className="text-xl sm:text-2xl font-bold text-text-dark mb-4 sm:mb-6">Корзина</h1>

          {loading && <p className="text-text-gray text-center py-8">Загрузка...</p>}

          {!loading && items.length === 0 && (
            <div className="bg-bg-white rounded-xl border border-border p-8 text-center">
              <p className="text-text-gray mb-4">Корзина пуста</p>
              <Link href="/catalog" className="inline-block bg-primary text-white px-6 py-2.5 rounded-lg hover:bg-primary-dark transition-colors font-medium">
                Перейти в каталог
              </Link>
            </div>
          )}

          {!loading && items.length > 0 && (
            <>
              <div className="space-y-3">
                {items.map((item) => (
                  <div key={`${item.productId}-${item.isPack}`} className={`bg-bg-white rounded-xl border ${item.isPack ? "border-green-300" : "border-border"} p-3 sm:p-4`}>
                    <div className="flex items-center gap-3 sm:gap-4">
                      <div className="w-12 h-12 sm:w-16 sm:h-16 bg-bg-light rounded-lg flex items-center justify-center overflow-hidden flex-shrink-0">
                        {item.product.image ? (
                          <Image src={item.product.image} alt={item.product.name} width={64} height={64} className="object-contain" />
                        ) : (
                          <span className="text-xl sm:text-2xl">📦</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-medium text-text-dark text-sm sm:text-base truncate">{item.product.name}</h3>
                        <p className="text-xs sm:text-sm text-text-gray">
                          {item.isPack
                            ? `🟢 ${item.product.packSize ? Math.round(item.quantity / item.product.packSize) : 1} уп. × ${item.product.packSize || item.quantity} шт. = ${item.quantity} шт. — скидка 10%`
                            : `${item.product.price.toLocaleString("ru-RU")} ₽ за шт.`}
                        </p>
                      </div>
                      <button onClick={() => removeItem(item.productId, item.isPack)} className="text-text-gray hover:text-danger transition-colors flex-shrink-0">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                    <div className="flex items-center justify-between mt-3 pl-[3.75rem] sm:pl-[5rem]">
                      {item.isPack ? (
                        <div className="flex items-center gap-2">
                          <button onClick={() => {
                            const ps = item.product.packSize || item.quantity;
                            updateQty(item.productId, item.quantity - ps, true);
                          }} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-green-300 flex items-center justify-center hover:bg-green-50 text-sm text-green-600">−</button>
                          <span className="w-8 sm:w-10 text-center font-medium text-sm text-green-700">
                            {item.product.packSize ? Math.round(item.quantity / item.product.packSize) : 1} уп.
                          </span>
                          <button onClick={() => {
                            const ps = item.product.packSize || item.quantity;
                            updateQty(item.productId, item.quantity + ps, true);
                          }} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-green-300 flex items-center justify-center hover:bg-green-50 text-sm text-green-600">+</button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button onClick={() => updateQty(item.productId, item.quantity - 1, false)} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-border flex items-center justify-center hover:bg-bg-light text-sm">−</button>
                          <span className="w-6 sm:w-8 text-center font-medium text-sm">{item.quantity}</span>
                          <button onClick={() => updateQty(item.productId, item.quantity + 1, false)} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-border flex items-center justify-center hover:bg-bg-light text-sm">+</button>
                        </div>
                      )}
                      <p className={`font-bold text-sm sm:text-base ${item.isPack ? "text-green-600" : "text-primary"}`}>{getItemPrice(item).toLocaleString("ru-RU")} ₽</p>
                    </div>
                  </div>
                ))}
              </div>
              {/* Promo code */}
              <div className="mt-4 bg-bg-white rounded-xl border border-border p-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="Промокод"
                    className="flex-1 border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                  <button onClick={applyPromo} className="px-4 py-2 bg-primary/10 text-primary rounded-lg text-sm font-medium hover:bg-primary/20 transition-colors">
                    Применить
                  </button>
                </div>
                {promoError && <p className="text-danger text-xs mt-2">{promoError}</p>}
                {promoDiscount && (
                  <div className="flex items-center justify-between mt-2 text-sm">
                    <span className="text-success">Промокод «{promoDiscount.code}» применён</span>
                    <button onClick={() => { setPromoDiscount(null); setPromoCode(""); }} className="text-text-gray hover:text-danger text-xs">Убрать</button>
                  </div>
                )}
              </div>

              {/* Summary */}
              <div className="mt-4 bg-bg-white rounded-xl border border-border p-4 sm:p-6">
                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-sm text-text-gray">
                    <span>Товаров: {items.reduce((s, i) => s + i.quantity, 0)}</span>
                    <span>{(subtotal + packDiscount).toLocaleString("ru-RU")} ₽</span>
                  </div>
                  {packDiscount > 0 && (
                    <div className="flex justify-between text-sm text-green-600">
                      <span>Скидка за упаковку (−10%)</span>
                      <span>−{packDiscount.toLocaleString("ru-RU")} ₽</span>
                    </div>
                  )}
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-sm text-success">
                      <span>Скидка по промокоду</span>
                      <span>-{discountAmount.toLocaleString("ru-RU")} ₽</span>
                    </div>
                  )}
                  <div className="border-t border-border pt-2 flex justify-between">
                    <span className="text-lg font-bold text-text-dark">Итого</span>
                    <span className="text-lg font-bold text-text-dark">{total.toLocaleString("ru-RU")} ₽</span>
                  </div>
                </div>
                <Link href="/checkout" className="block w-full bg-accent hover:bg-accent-dark text-white px-8 py-3 rounded-lg transition-colors font-medium text-lg text-center">
                  Оставить заявку
                </Link>
              </div>
              {items.length > 0 && recommendations.length > 0 && (
                <div className="mt-6 sm:mt-8">
                  <h2 className="text-base sm:text-lg font-bold text-text-dark mb-3 sm:mb-4">Вам также может понравиться</h2>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
                    {recommendations.map((rec) => (
                      <Link key={rec.id} href={`/product/${rec.slug}`} className="bg-bg-white rounded-xl border border-border p-3 hover:shadow-lg transition-shadow group">
                        <div className="relative aspect-square mb-2 bg-bg-light rounded-lg flex items-center justify-center overflow-hidden">
                          {rec.image ? (
                            <Image src={rec.image} alt={rec.name} fill className="object-contain p-2 group-hover:scale-105 transition-transform" />
                          ) : (
                            <div className="text-text-light text-2xl">📦</div>
                          )}
                          {rec.oldPrice && (
                            <span className="absolute top-1 left-1 bg-danger text-white text-xs font-bold px-1.5 py-0.5 rounded">
                              -{Math.round(((rec.oldPrice - rec.price) / rec.oldPrice) * 100)}%
                            </span>
                          )}
                        </div>
                        <h3 className="text-xs font-medium text-text-dark line-clamp-2 mb-1 group-hover:text-primary transition-colors">{rec.name}</h3>
                        <p className="text-sm font-bold text-text-dark">{rec.price.toLocaleString("ru-RU")} ₽</p>
                        <p className="text-xs text-text-gray">{rec.category.name}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
