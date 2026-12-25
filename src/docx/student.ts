import { rightAnswer } from '../core/shuffle';
import type { Paper } from '../core/shuffle';
import type { Block, Inline, Test } from '../core/types';

/*
 * What a student may see. This type has no field for answers, notes or right options,
 * and the student file is made only from it.
 */

export interface StudentQuestion {
	number: number;
	points: number;
	stem: Block[];
	options: Inline[][];
	choice: 'options' | 'truefalse' | 'written';
	/** More than one option is right, which students must know. */
	several: boolean;
	lines: number;
}

export interface StudentSection {
	title: Inline[] | null;
	intro: Block[];
	breaks: number[];
	questions: StudentQuestion[];
}

export interface StudentPaper {
	title: Inline[];
	letter: string | null;
	total: number;
	intro: Block[];
	sections: StudentSection[];
}

export function studentPaper(test: Test, paper: Paper): StudentPaper {
	return {
		title: test.title,
		letter: paper.letter,
		total: test.total,
		intro: test.intro,
		sections: paper.sections.map(({ section, questions }) => ({
			title: section.title,
			intro: section.intro,
			breaks: section.breaks,
			questions: questions.map((pq) => ({
				number: pq.number,
				points: pq.question.points,
				stem: pq.question.stem,
				options: pq.options.map((o) => o.inlines),
				choice: pq.question.kind === 'choice' ? 'options' : pq.question.kind === 'truefalse' ? 'truefalse' : 'written',
				several: pq.question.kind === 'choice' && (rightAnswer(pq) ?? '').includes(','),
				lines: pq.question.kind === 'short' ? pq.question.lines : 0,
			})),
		})),
	};
}
