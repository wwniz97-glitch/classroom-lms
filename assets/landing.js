import { availabilityText, categories, money, products } from "./catalog.js?v=local-assets";

const grid = document.querySelector("#productGrid");
const tabs = document.querySelector("#categoryTabs");
const searchInput = document.querySelector("#searchInput");
const sortSelect = document.querySelector("#sortSelect");
let activeCategory = "all";

function productMatches(product) {
  const search = searchInput.value.trim().toLowerCase();
  const categoryOk = activeCategory === "all" || product.category === activeCategory;
  const searchText = `${product.brand} ${product.model} ${product.type} ${product.specs.join(" ")}`.toLowerCase();
  return categoryOk && (!search || searchText.includes(search));
}

function sortedProducts(items) {
  if (sortSelect.value === "priceAsc") return [...items].sort((a, b) => a.price - b.price);
  if (sortSelect.value === "priceDesc") return [...items].sort((a, b) => b.price - a.price);
  return items;
}

function renderTabs() {
  tabs.innerHTML = categories
    .map(
      (category) =>
        `<button class="${category.id === activeCategory ? "is-active" : ""}" data-category="${category.id}">${category.title}</button>`
    )
    .join("");
}

function renderProducts() {
  const visible = sortedProducts(products.filter(productMatches));
  grid.innerHTML = visible
    .map(
      (product) => `
        <article class="product-card">
          <div class="product-image" style="background-image:url('${product.image}')">
            <span>${product.badge}</span>
          </div>
          <div class="product-body">
            <div class="product-topline">
              <span>${product.type}</span>
              <span class="${product.availability === "in-stock" ? "stock" : "preorder"}">${availabilityText[product.availability]}</span>
            </div>
            <h3>${product.brand} ${product.model}</h3>
            <p>${product.description}</p>
            <div class="specs">
              ${product.specs.map((spec) => `<span>${spec}</span>`).join("")}
            </div>
            <div class="product-footer">
              <strong>${money(product.price)}</strong>
              <a href="miniapp.html#${product.id}">В корзину</a>
            </div>
          </div>
        </article>
      `
    )
    .join("");

  if (!visible.length) {
    grid.innerHTML = `<p class="empty">По такому запросу ничего не найдено.</p>`;
  }
}

tabs.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  activeCategory = button.dataset.category;
  renderTabs();
  renderProducts();
});

searchInput.addEventListener("input", renderProducts);
sortSelect.addEventListener("change", renderProducts);

renderTabs();
renderProducts();
