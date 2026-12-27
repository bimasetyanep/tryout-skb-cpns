export function renderPackageListSkeleton(count = 3) {
  const cards = Array.from({ length: count })
    .map(
      () => `
      <div class="card skeleton-card" aria-hidden="true">
        <div class="skeleton skeleton--badge"></div>
        <div class="skeleton skeleton--title"></div>
        <div class="skeleton skeleton--text"></div>
        <div class="skeleton skeleton--text short"></div>
        <div class="skeleton-row">
          <div class="skeleton skeleton--btn"></div>
          <div class="skeleton skeleton--btn small"></div>
        </div>
      </div>`
    )
    .join('');

  return `<div class="package-grid">${cards}</div>`;
}

export function renderPageSkeleton() {
  return `
    <div class="page-container">
      <div class="card skeleton-card" aria-hidden="true">
        <div class="skeleton skeleton--title"></div>
        <div class="skeleton skeleton--text"></div>
        <div class="skeleton skeleton--text short"></div>
      </div>
    </div>
  `;
}