# Paper Sets

Write exam, test or quiz questions in a note. You get a printable Word (.docx) paper or worksheet for students and an answer key for you. With a license, you also get shuffled versions A to F. Each version has its own key. You get a one-page marking grid too.

![A test note](docs/1-note.png)

## Install

1. Open **Settings → Community plugins → Browse**.
2. Search for **Paper Sets**.
3. Select **Install**, then **Enable**.

Directory page: https://community.obsidian.md/plugins/paper-sets

## How to use it

1. Open the command palette and run **Create sample test note**. The new note shows every part of the format.
2. Change the questions, or write your own test in the same way.
3. Run **Export test to Word**.
4. The window may list problems. Press a line number to jump to that line, then fix it.
5. Press **Student paper**, **Answer key** or **Both**.
6. The window shows where it saved the files. Obsidian does not list Word files unless you turn on **Settings → Files and links → Show all file types** (called **Detect all file extensions** in older versions).

![The export window](docs/2-export.png)

## How to write questions

```markdown
# Science quiz

Text here is printed at the top of the paper.

## Part 1

1. What do plants take in from the air? (2 points)
   - [ ] Oxygen
   - [x] Carbon dioxide
   - [ ] All of the above

2. Which gas do people breathe? (2 points)
   A) Oxygen
   B) Neon
   Answer: A

3. The Sun is a planet. (1 point)
   Answer: False

4. Why does ice float? (4 points, pinned)
   Lines: 4
   Answer: Ice is less dense than water.
   Marking note: Accept any answer about density.
```

1. A question starts with a number at the start of the line.
2. Put points in brackets at the end of the question. A question without points counts as 1 point.
3. Mark the right option with `[x]`, or use A) B) C) and an `Answer:` line. More than one option can be right.
4. `Lines: 4` sets the empty lines for a written answer. The default is 3.
5. Everything after `Answer:` or `Marking note:` goes only in the answer key. This lasts until the next question or heading.
6. A `##` heading starts a new part. Text under the heading is printed above the questions in that part.
7. `Page break` on a line of its own starts a new page.
8. Text in `%% comments %%` is never printed.
9. You can use pictures from your vault, tables, lists, bold text and italic text.

## Shuffled versions

1. Choose A to B, up to A to F, and press **Make versions**.
2. Parts stay in the same order. Questions move only inside their own part.
3. `(2 points, pinned)` keeps a question in its place. `(2 points, keep options)` keeps the order of its options.
4. "All of the above" and "None of the above" stay last. Some options name letters, such as "Both A and B". If a question has an option like this, its options are not shuffled.
5. If a question names another question by number, that part keeps its order.
6. Each set has a code. It is printed on every key. The same code and the same note give you the same papers again. If the note has changed since then, the window tells you.

![The preview of shuffled versions](docs/3-preview.png)

## Payment is required for full access

| Free, no limits | Paid, 12 USD once |
| --- | --- |
| Reading and checking your questions | Versions A to F with shuffled questions and options |
| One student paper | One answer key for each version |
| Its answer key | One-page marking grid |
| A preview of the shuffled versions | Printing a set again from its code |

To unlock, press **Preview versions**, then **Buy**. Paste the license key from your receipt and press **Unlock**.

## Network use

The plugin uses the network only when you press **Unlock**. It then sends your license key and the product number to Gumroad (api.gumroad.com) to check the key. After that, the plugin works offline. It never sends your notes. It does not track you. The **Buy** button opens the shop page in your browser.

## Limits

1. Math is not turned into formulas. The paper shows the text as you typed it, such as `$x^2$`. You get a warning before you export.
2. The words on the paper, such as Name, Date and Points, are in English. Questions can be in other languages. The plugin can spot "All of the above" and options that name letters in English and Thai. For other languages, use `keep options`.
3. Right-to-left text has not been tested.
4. A question can have 2 to 8 options.
5. The marking grid fits one page for up to 150 questions.
6. Pictures from the web and embedded notes do not work. Save web pictures in your vault instead.
7. The plugin never replaces a file. If a file name is already in use, the new file gets a number.
8. Check each paper and key before you hand them out.

## How it was made

Built by an AI agent and tested in the app: Obsidian 1.12.7 and 1.16.2 on a Mac. The phone layout was tested only in Obsidian's phone mode on a Mac, not on a real phone. Windows and Linux were not tested. The Word files were checked with LibreOffice and macOS, not with Microsoft Word.

## For developers

Run `npm install --ignore-scripts`, then `npm run check`. It runs lint, type check, tests and build. Source: https://github.com/ahulax/paper-sets

## Credits

- [docx](https://github.com/dolanmiu/docx), MIT license, writes the Word files. It includes [fflate](https://github.com/101arrowz/fflate) and [nanoid](https://github.com/ai/nanoid), both MIT license.

Paper Sets has the MIT license. See [LICENSE](LICENSE).
