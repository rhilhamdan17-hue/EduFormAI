declare module "word-extractor" {
  export default class WordExtractor {
    extract(input: string | Buffer): Promise<{
      getBody(): string;
      getHeaders(options?: { includeFooters?: boolean }): string;
      getFooters(): string;
      getFootnotes(): string;
      getEndnotes(): string;
      getTextboxes(options?: { includeBody?: boolean }): string;
    }>;
  }
}
