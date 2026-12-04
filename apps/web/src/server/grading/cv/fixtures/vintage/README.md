# Vintage card fixtures

Used by the card-stock background fallback tests in `card-stock-precheck.test.ts`.
No live network, no Gemini.

## billy-t206.jpg

T206 White Borders portrait of Billy Gilbert, St. Louis Cardinals, 1909–1911.

- Source file: `Billy_Gilbert,_St._Louis_Cardinals,_baseball_card_portrait.jpg` (588×1024)
- Wikimedia Commons: https://commons.wikimedia.org/wiki/File:Billy_Gilbert,_St._Louis_Cardinals,_baseball_card_portrait.jpg
- Library of Congress: https://www.loc.gov/pictures/item/2008676416/
- Artist / sponsor: American Tobacco Company
- License: Public domain (PD-US). Attribution is not required.
- SHA-1 of this file: `88a4e997a282aaae8ec8e4c76cee29aca71b069e`

The Commons original is already 588×1024, so it is committed at that size. A further area-resize + JPEG re-encode added ringing that no longer looks like cream card stock, which would hide the production bug this fixture exists to catch.

Esther Morrison card-back (CC BY-SA 4.0) was used in the Grading Lead's offline Python notes but is not committed here. Cream/dark/busy desk cases are generated in the test from this T206 front.
