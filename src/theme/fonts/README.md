# Interface fonts

Post-It's interface is set in **Poppins** (every word) and **Orbitron** (the
product name and the clock), as in every APG app (docs/DECISIONS.md D52). From
3 to 28 Dec 2026 it was Manrope and Sora. Bundled with the app, so nothing is
installed on the office computers and nothing is fetched at run time.

| File | Used for | Licence | From |
| --- | --- | --- | --- |
| `Poppins-Regular.ttf`, `-Medium`, `-SemiBold` | all interface text, and the Marketing designs that name Poppins | SIL Open Font License 1.1 (`OFL-Poppins.txt`) | google/fonts `ofl/poppins` |
| `Orbitron-Variable.ttf` | the product name and the clock | SIL Open Font License 1.1 (`OFL-Orbitron.txt`) | google/fonts `ofl/orbitron` (`Orbitron[wght].ttf`) |

The same Poppins and Orbitron files as the ID maker's
`windows/IdMaker.App/UiFonts`. The flyer keeps its own Montserrat: it is a
printed design, not the interface.
