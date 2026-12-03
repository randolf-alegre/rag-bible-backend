export interface QuestionPassage {
  reference: string;
  content: string;
  similarity?: number;
}

export interface QuestionAnswer {
  answer: string;
  passages?: QuestionPassage[];
  reused?: boolean;
}

