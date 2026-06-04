export const categories = [
  { id: "all", title: "Все" },
  { id: "moto", title: "Мото" },
  { id: "bike", title: "Велосипеды" },
  { id: "scooter", title: "Электросамокаты" },
  { id: "atv", title: "Квадроциклы" },
  { id: "sup", title: "SUP" }
];

export const products = [
  {
    id: "motax-xr250",
    category: "moto",
    type: "Питбайк",
    brand: "Motax",
    model: "XR 250",
    price: 189900,
    availability: "in-stock",
    badge: "Хит",
    image: "assets/img/pitbike.svg",
    specs: ["250 см³", "21/18 колеса", "6 передач", "электростартер"],
    description: "Легкий питбайк для грунтовых дорог, дачи и тренировок."
  },
  {
    id: "urban-eagle-s9",
    category: "scooter",
    type: "Электросамокат",
    brand: "Urban Eagle",
    model: "S9 Pro",
    price: 64900,
    availability: "in-stock",
    badge: "Город",
    image: "assets/img/escooter.svg",
    specs: ["до 45 км", "500 Вт", "10 дюймов", "IP54"],
    description: "Складной самокат для города с хорошим запасом хода."
  },
  {
    id: "northline-gravel",
    category: "bike",
    type: "Гравийный велосипед",
    brand: "Northline",
    model: "Gravel 500",
    price: 87900,
    availability: "preorder",
    badge: "Под заказ",
    image: "assets/img/gravel-bike.svg",
    specs: ["алюминий", "2×10", "дисковые тормоза", "700C"],
    description: "Универсальный велосипед для асфальта, парков и длинных маршрутов."
  },
  {
    id: "taiga-atv-200",
    category: "atv",
    type: "Квадроцикл",
    brand: "Taiga",
    model: "ATV 200",
    price: 279000,
    availability: "in-stock",
    badge: "4×2",
    image: "assets/img/atv.svg",
    specs: ["200 см³", "вариатор", "лебедка", "фаркоп"],
    description: "Практичная техника для загородных поездок и хозяйственных задач."
  },
  {
    id: "wavecraft-touring",
    category: "sup",
    type: "SUP-борд",
    brand: "WaveCraft",
    model: "Touring 11'6",
    price: 42900,
    availability: "in-stock",
    badge: "Комплект",
    image: "assets/img/sup.svg",
    specs: ["11'6", "до 150 кг", "весло", "насос"],
    description: "Надувной SUP для прогулок, путешествий и спокойной воды."
  },
  {
    id: "volt-hardtail",
    category: "bike",
    type: "Электровелосипед",
    brand: "Volt",
    model: "Hardtail E-29",
    price: 139900,
    availability: "in-stock",
    badge: "E-bike",
    image: "assets/img/ebike.svg",
    specs: ["29 дюймов", "750 Вт", "до 70 км", "Shimano"],
    description: "Электровелосипед для ежедневных поездок и легкого бездорожья."
  }
];

export const money = (value) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0
  }).format(value);

export const availabilityText = {
  "in-stock": "В наличии",
  preorder: "Под заказ"
};
