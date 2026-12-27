export function renderPlaceholderPage(container, { title, stage, description }) {
  container.innerHTML = `
    <main class="page-container">
      <section class="card empty-state">
        <span class="badge badge--teal">${stage}</span>
        <h2>${title}</h2>
        <p class="muted">${description}</p>
        <a href="#/tryout" class="btn btn--outline">Kembali ke Daftar Tryout</a>
      </section>
    </main>
  `;
}