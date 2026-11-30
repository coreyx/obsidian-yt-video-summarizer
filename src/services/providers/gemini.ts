import { GoogleGenerativeAI } from '@google/generative-ai';
import { AIModelProvider, GenerateTopicsOptions } from 'src/types';
import { buildTopicGenerationPrompt, parseTopicTags } from '../../utils/vaultTags';
import { buildVideoTopicsPrompt, parseVideoTopics } from '../../utils/videoTopics';
import { buildVideoDescriptionPrompt, parseVideoDescription } from '../../utils/videoDescription';

export class GeminiProvider implements AIModelProvider {
    private client: GoogleGenerativeAI;
    private model: string;
    private maxTokens: number;
    private temperature: number;

    constructor(
        apiKey: string,
        model: string,
        maxTokens: number,
        temperature: number
    ) {
        this.client = new GoogleGenerativeAI(apiKey);
        this.model = model;
        this.maxTokens = maxTokens;
        this.temperature = temperature;
    }

    async testConnection(): Promise<boolean> {
        try {
            const model = this.client.getGenerativeModel({ model: this.model });
            await model.generateContent('test');
            return true;
        } catch (error) {
            console.error('Gemini connection test failed:', error);
            return false;
        }
    }

    async summarizeVideo(videoId: string, prompt: string): Promise<string> {
        const model = this.client.getGenerativeModel({
            model: this.model,
            generationConfig: {
                maxOutputTokens: this.maxTokens,
                temperature: this.temperature
            }
        });

        try {
            const result = await model.generateContent(prompt);
            const response = await result.response;
            let text = response.text();
            
            if (response.candidates && response.candidates[0] && response.candidates[0].finishReason === 'MAX_TOKENS') {
                text += '\n\n[Summary truncated due to max token limit. Please increase "Max Tokens" in settings.]';
            }
            
            return text;
        } catch (error) {
            console.error('Error generating summary with Gemini:', error);
            throw error;
        }
    }

    async extractThumbnailText(imageBase64: string, mimeType = 'image/jpeg'): Promise<string> {
        try {
            const model = this.client.getGenerativeModel({ model: this.model });
            const result = await model.generateContent([
                {
                    inlineData: {
                        data: imageBase64,
                        mimeType: mimeType
                    }
                },
                "Extract and transcribe all text visible in this YouTube video thumbnail image. Return ONLY the transcribed text without quotes, markdown headers, or introductory text. If no text is visible, reply with nothing."
            ]);
            const response = await result.response;
            return response.text().trim();
        } catch (error) {
            console.warn('Gemini thumbnail vision extraction failed or not supported by current model:', error);
            return '';
        }
    }

    async generateTopics(summaryText: string, options?: GenerateTopicsOptions): Promise<string[]> {
        try {
            const model = this.client.getGenerativeModel({
                model: this.model,
                generationConfig: {
                    maxOutputTokens: 200,
                    temperature: 0.2
                }
            });
            const prompt = buildTopicGenerationPrompt(summaryText, options);
            const result = await model.generateContent(prompt);
            const response = await result.response;
            return parseTopicTags(response.text());
        } catch (error) {
            console.warn('Gemini topic tag generation failed:', error);
            return [];
        }
    }

    async inferVideoTopics(transcriptText: string, title?: string): Promise<string[]> {
        try {
            const model = this.client.getGenerativeModel({
                model: this.model,
                generationConfig: {
                    maxOutputTokens: 200,
                    temperature: 0.2
                }
            });
            const result = await model.generateContent(buildVideoTopicsPrompt(transcriptText, title));
            const response = await result.response;
            return parseVideoTopics(response.text());
        } catch (error) {
            console.warn('Gemini video topic inference failed:', error);
            return [];
        }
    }

    async describeVideo(transcriptText: string, title?: string): Promise<string> {
        try {
            const model = this.client.getGenerativeModel({
                model: this.model,
                generationConfig: {
                    maxOutputTokens: 100,
                    temperature: 0.2
                }
            });
            const result = await model.generateContent(buildVideoDescriptionPrompt(transcriptText, title));
            const response = await result.response;
            return parseVideoDescription(response.text()) ?? '';
        } catch (error) {
            console.warn('Gemini video description failed:', error);
            return '';
        }
    }
}
