// Schalter für die Website. Bereich freischalten: false → true, speichern, pushen.
window.SITE = {
  props: {
    notesOnline: false,        // Startseite: Kachel „Notes“
    experimentsOnline: false   // Projects: Kachel „Experiments“
  },
  cv: { en: 'cv.pdf', de: 'cv-de.pdf' },   // Lebenslauf je Sprache
  unlocked: {
    electromagnetism: true,    // Visualizations: Elektrodynamik
    mechanics: true            // Visualizations: Mechanik
  }
};
