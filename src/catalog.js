// Catalogue : chaque titre porte les pays où l'éditeur a cédé les droits.
export const BOOKS = [
  { id: "b1", title: "Les Soleils des indépendances", format: "ebook", countries: ["CI", "SN", "FR", "MG"] },
  { id: "b2", title: "Contes de la savane", format: "audio", countries: ["SN", "CI"] },
  { id: "b3", title: "Guide du bac maths", format: "ebook", countries: ["*"] },
];

export const findBook = (id) => BOOKS.find((b) => b.id === id) || null;
