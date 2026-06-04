import { availabilityText, categories, money, products } from "./catalog.js?v=local-assets";

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const appList = document.querySelector("#appList");
const appCategories = document.querySelector("#appCategories");
const appSearch = document.querySelector("#appSearch");
const availability = document.querySelector("#appAvailability");
const dialog = document.querySelector("#productDialog");
const dialogBody = document.querySelector("#dialogBody");
const closeProduct = document.querySelector("#closeProduct");
const cartButton = document.querySelector("#cartButton");
const cartDrawer = document.querySelector("#cartDrawer");
const closeCart = document.querySelector("#closeCart");
const drawerBackdrop = document.querySelector("#drawerBackdrop");
const cartItems = document.querySelector("#cartItems");
const cartTotal = document.querySelector("#cartTotal");
const cartCount = document.querySelector("#cartCount");
const payButton = document.querySelector("#payButton");

let activeCategory = "all";
const cart = new Map();

function matches(product) {
  const search = appSearch.value.trim().toLowerCase();
  const categoryOk = activeCategory === "all" || product.category === activeCategory;
  const availabilityOk = availability.value === "all" || product.availability === availability.value;
  const text = `${product.brand} ${product.model} ${product.type} ${product.specs.join(" ")}`.toLowerCase();
  return categoryOk && availabilityOk && (!search || text.includes(search));
}

function renderCategories() {
  appCategories.innerHTML = categories
    .map(
      (category) =>
        `<button class="${category.id === activeCategory ? "active" : ""}" data-category="${category.id}">${category.title}</button>`
    )
    .join("");
}

function renderList() {
  const visible = products.filter(matches);
  appList.innerHTML = visible
    .map(
      (product) => `
        <article class="app-card" data-id="${product.id}">
          <img src="${product.image}" alt="${product.brand} ${product.model}" />
          <div>
            <span class="app-card-type">${product.type}</span>
            <h2>${product.brand} ${product.model}</h2>
            <p>${product.specs.slice(0, 3).join(" · ")}</p>
            <div class="app-card-bottom">
              <strong>${money(product.price)}</strong>
              <span>${availabilityText[product.availability]}</span>
            </div>
          </div>
        </article>
      `
    )
    .join("");

  if (!visible.length) {
    appList.innerHTML = `<p class="app-empty">Ничего не найдено</p>`;
  }
}

function openProduct(product) {
  dialogBody.innerHTML = `
    <img class="dialog-image" src="${product.image}" alt="${product.brand} ${product.model}" />
    <p class="dialog-type">${product.type} · ${availabilityText[product.availability]}</p>
    <h2>${product.brand} ${product.model}</h2>
    <p>${product.description}</p>
    <div class="dialog-specs">
      ${product.specs.map((spec) => `<span>${spec}</span>`).join("")}
    </div>
    <div class="dialog-buy">
      <strong>${money(product.price)}</strong>
      <button data-add="${product.id}">Добавить</button>
    </div>
  `;
  dialog.showModal();
}

function renderCart() {
  const entries = [...cart.entries()];
  const total = entries.reduce((sum, [id, count]) => {
    const product = products.find((item) => item.id === id);
    return sum + product.price * count;
  }, 0);
  const count = entries.reduce((sum, [, itemCount]) => sum + itemCount, 0);

  cartCount.textContent = String(count);
  cartTotal.textContent = money(total);
  payButton.disabled = !count;

  cartItems.innerHTML = entries
    .map(([id, count]) => {
      const product = products.find((item) => item.id === id);
      return `
        <div class="cart-item">
          <img src="${product.image}" alt="${product.brand} ${product.model}" />
          <div>
            <strong>${product.brand} ${product.model}</strong>
            <span>${count} × ${money(product.price)}</span>
          </div>
          <button data-remove="${id}" aria-label="Удалить">×</button>
        </div>
      `;
    })
    .join("");

  if (!entries.length) {
    cartItems.innerHTML = `<p class="app-empty">Корзина пока пустая</p>`;
  }
}

function addToCart(id) {
  cart.set(id, (cart.get(id) || 0) + 1);
  renderCart();
  tg?.HapticFeedback?.impactOccurred("light");
}

function openCart() {
  cartDrawer.classList.add("open");
  drawerBackdrop.classList.add("open");
}

function closeCartDrawer() {
  cartDrawer.classList.remove("open");
  drawerBackdrop.classList.remove("open");
}

appCategories.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  activeCategory = button.dataset.category;
  renderCategories();
  renderList();
});

appList.addEventListener("click", (event) => {
  const card = event.target.closest(".app-card");
  if (!card) return;
  const product = products.find((item) => item.id === card.dataset.id);
  openProduct(product);
});

dialogBody.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (!button) return;
  addToCart(button.dataset.add);
  dialog.close();
});

cartItems.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove]");
  if (!button) return;
  const count = cart.get(button.dataset.remove) || 0;
  if (count <= 1) cart.delete(button.dataset.remove);
  else cart.set(button.dataset.remove, count - 1);
  renderCart();
});

payButton.addEventListener("click", () => {
  const payload = [...cart.entries()].map(([id, count]) => ({ id, count }));
  const message = JSON.stringify({ type: "checkout", payload });

  if (tg?.sendData) {
    tg.sendData(message);
    tg.close();
    return;
  }

  alert("В Telegram здесь отправится заказ боту для создания счета.");
});

closeProduct.addEventListener("click", () => dialog.close());
cartButton.addEventListener("click", openCart);
closeCart.addEventListener("click", closeCartDrawer);
drawerBackdrop.addEventListener("click", closeCartDrawer);
appSearch.addEventListener("input", renderList);
availability.addEventListener("change", renderList);

renderCategories();
renderList();
renderCart();

const initialId = window.location.hash.slice(1);
if (initialId) {
  const product = products.find((item) => item.id === initialId);
  if (product) openProduct(product);
}
