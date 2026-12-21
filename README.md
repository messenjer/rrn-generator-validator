# Belgian National Register Number Generator and Validator

A single-page tool (`index.html`, no build) to generate test Belgian national register numbers (RRN / NISS) and validate existing ones.

Open `index.html` in a browser. Run the tests with `node test.mjs` (no dependencies).

The Random batch section draws up to 100 distinct numbers at once, filtered by type, gender and age, and copies them one per line or as CSV.

## Number layout

`YY MM DD CCC KK`: birth year, month and day, a counter, and two check digits. The counter runs from 001 to 998: odd for a man, even for a woman. The validator accepts dots, dashes and spaces, as in `85.07.30-033.28`.

## Check digits

The check digits are `97 - (N mod 97)`, where `N` is the first 9 digits read as a number. For a birth in 2000 or later, a `2` is put in front of the 9 digits first: `97 - ((2000000000 + N) mod 97)`.

The number does not store the century. The validator tries both 19xx and 20xx, and the one whose check digits match gives the birth year. A 9-digit base never gives the same check digits for both centuries. A number can therefore be valid for a birth in 2040.

## Bis numbers

Bis numbers are temporary NISS numbers, given by the BCSS / KSZ (Crossroads Bank for Social Security) to people who are not in the national register. Testers often call them "temporary NISS" ("NISS temporaire"). The name is loose: a bis number does not expire, and NISS covers both national register numbers and bis numbers. A person who later enters the national register gets a regular number in place of the bis number. Bis numbers use the same layout and the same check digits, with an offset on the month:

- **Month + 40**: the gender was known when the number was assigned (months 41 to 52).
- **Month + 20**: the gender was unknown when the number was assigned (months 21 to 32). The counter parity does not carry a gender.

The birth date can be partly or fully unknown: day `00`, and/or month `00`, which becomes `40` or `20` with the offset. A `00` day or month is only valid in a bis number.

Reference: the BCSS / KSZ documentation on bis numbers.
