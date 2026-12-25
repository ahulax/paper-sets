/** The note made by "Create sample test note". It shows every part of the format. */
export const SAMPLE_NAME = 'Sample test';

export const SAMPLE_NOTE = `# Science quiz: water and plants

Read every question twice. You have 30 minutes.

## Part 1: Choose the right answer

1. What do plants take in from the air to make food? (2 points)
   - [ ] Oxygen
   - [x] Carbon dioxide
   - [ ] Nitrogen
   - [ ] Helium

2. Which of these is a form of water? (2 points)
   - [ ] Ice
   - [ ] Steam
   - [ ] Snow
   - [x] All of the above

3. Which gas do people need to breathe? (2 points)
   A) Oxygen
   B) Argon
   C) Neon
   D) Both B and C
   Answer: A

## Part 2: True or false

4. Water boils at a lower temperature on a high mountain. (1 point)
   Answer: True

5. The Sun is a planet. (1 point)
   Answer: False. It is a star.

## Part 3: Write your answer

6. Look at the table. Which plant grew the most, and by how much? (3 points, pinned)

   | Plant | Week 1 | Week 4 |
   | ----- | -----: | -----: |
   | Bean  |   4 cm |  19 cm |
   | Mint  |   6 cm |  11 cm |

   Lines: 2
   Answer: The bean. It grew 15 cm.
   Marking note: 2 points for the plant, 1 point for the number.

7. Explain why ice floats on water. (4 points)
   Lines: 4
   Answer: Water expands when it freezes, so ice is less dense than liquid water.

%% How this format works

Text between two percent signs, like this part, is never printed.

- A question starts with a number at the start of the line. Points go in brackets at the end.
- Options: put [x] in front of the right one. Or write A) B) C) and an Answer line with the letter.
- True or false: write "Answer: True" or "Answer: False".
- Written answer: write "Answer:" and the answer. "Lines: 4" sets the empty lines for students.
- Everything after "Answer:" or "Marking note:" goes only in the answer key, up to the next question.
- (2 points, pinned) keeps a question in its place when questions are shuffled.
- (2 points, keep options) keeps the options in this order.
- A heading with ## starts a new part. Parts always keep their order.
- "Page break" on a line of its own starts a new page.
%%
`;
