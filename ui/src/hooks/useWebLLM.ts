import { useState, useRef, useCallback, useEffect } from 'react';
import { CreateMLCEngine, InitProgressReport, MLCEngine } from '@mlc-ai/web-llm';
import type { AiSettings, Commit } from '../types';

const STORY_CACHE_KEY = 'reporewind_story_cache_v1';
const MAX_CACHED_STORIES = 60;
const WEBLLM_MODEL = 'Phi-3-mini-4k-instruct-q4f16_1-MLC';

type NavigatorWithGpu = Navigator & {
  gpu?: {
    requestAdapter: () => Promise<unknown | null>;
  };
};

interface CachedStoryMap {
  [key: string]: { text: string; updatedAt: number };
}

function loadStoryCache(): CachedStoryMap {
  try {
    const raw = localStorage.getItem(STORY_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CachedStoryMap) : {};
  } catch {
    return {};
  }
}

function saveStoryCache(cache: CachedStoryMap) {
  try {
    const entries = Object.entries(cache).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const trimmed = Object.fromEntries(entries.slice(0, MAX_CACHED_STORIES));
    localStorage.setItem(STORY_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
}

export function buildEraPrompt(commits: Commit[], targetIdx: number, repoName: string): string {
  const safeIdx = Math.max(0, Math.min(targetIdx, commits.length - 1));
  const windowSize = 24;
  const startIdx = Math.max(0, safeIdx - windowSize + 1);
  const windowCommits = commits.slice(startIdx, safeIdx + 1);

  const authorCounts = new Map<string, number>();
  const dirCounts = new Map<string, number>();

  for (const c of windowCommits) {
    authorCounts.set(c.author, (authorCounts.get(c.author) || 0) + 1);
    for (const ch of c.changes) {
      const topDir = ch.path.includes('/') ? ch.path.split('/')[0] : '(root)';
      dirCounts.set(topDir, (dirCounts.get(topDir) || 0) + 1);
    }
  }

  const topAuthors = [...authorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, cnt]) => `${name} (${cnt})`)
    .join(', ');

  const topDirs = [...dirCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([dir, cnt]) => `${dir} (${cnt})`)
    .join(', ');

  const startDate = windowCommits[0]?.date ? new Date(windowCommits[0].date).toLocaleDateString() : '';
  const endDate = windowCommits[windowCommits.length - 1]?.date
    ? new Date(windowCommits[windowCommits.length - 1].date).toLocaleDateString()
    : '';

  // Keep prompt comfortably inside 4k token windows (~5.2k chars max)
  const commitLines: string[] = [];
  let charBudget = 4200;

  for (let i = windowCommits.length - 1; i >= 0; i--) {
    const c = windowCommits[i];
    const subject = c.message.split('\n')[0].slice(0, 110);
    const sampleFiles = c.changes
      .slice(0, 4)
      .map((ch) => `${ch.status}:${ch.path}`)
      .join(', ');
    const more = c.changes.length > 4 ? ` +${c.changes.length - 4}` : '';
    const line = `- ${c.hash.slice(0, 7)} [${c.author}]: ${subject}${sampleFiles ? ` (${sampleFiles}${more})` : ''}`;

    if (charBudget - line.length < 0) break;
    charBudget -= line.length + 1;
    commitLines.unshift(line);
  }

  return `Repository: ${repoName} (Commit ${safeIdx + 1}/${commits.length})
Era window: ${startDate} to ${endDate} (${windowCommits.length} commits shown, ${startIdx > 0 ? `${startIdx} earlier commits omitted` : 'from initial commit'})
Active contributors: ${topAuthors || 'Unknown'}
Hot directories: ${topDirs || 'N/A'}

Provide a short title for this era and a crisp 2-3 sentence summary of the architectural evolution and main features delivered.

Commits:
${commitLines.join('\n')}`;
}

export interface GenerateStoryParams {
  commits: Commit[];
  targetIdx: number;
  repoName: string;
  aiSettings: AiSettings;
  onUpdate: (text: string, fromCache: boolean) => void;
  forceRefresh?: boolean;
}

export function useWebLLM() {
  const [engine, setEngine] = useState<MLCEngine | null>(null);
  const [progressText, setProgressText] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [webGpuAvailable, setWebGpuAvailable] = useState<boolean | null>(null);
  const [webGpuReason, setWebGpuReason] = useState<string | null>(null);
  const engineRef = useRef<MLCEngine | null>(null);
  const storyCacheRef = useRef<CachedStoryMap>(loadStoryCache());

  useEffect(() => {
    let canceled = false;
    const checkGpu = async () => {
      const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithGpu) : undefined;
      if (!nav?.gpu) {
        if (!canceled) {
          setWebGpuAvailable(false);
          setWebGpuReason('WebGPU is not supported in this browser. Switch to Ollama or OpenAI API.');
        }
        return;
      }
      try {
        const adapter = await nav.gpu.requestAdapter();
        if (!canceled) {
          if (adapter) {
            setWebGpuAvailable(true);
            setWebGpuReason(null);
          } else {
            setWebGpuAvailable(false);
            setWebGpuReason('No compatible WebGPU adapter found. Try Ollama or OpenAI API.');
          }
        }
      } catch {
        if (!canceled) {
          setWebGpuAvailable(false);
          setWebGpuReason('WebGPU probe failed. Use Ollama or OpenAI API instead.');
        }
      }
    };
    checkGpu();
    return () => {
      canceled = true;
    };
  }, []);

  const getStoryCacheKey = useCallback(
    (repoName: string, commitHash: string, aiSettings: AiSettings) => {
      const modelKey =
        aiSettings.provider === 'webgpu'
          ? WEBLLM_MODEL
          : aiSettings.provider === 'ollama'
            ? aiSettings.ollamaModel
            : aiSettings.openaiModel;
      return `${aiSettings.provider}:${modelKey}:${repoName}:${commitHash}`;
    },
    []
  );

  const getCachedStory = useCallback(
    (repoName: string, commitHash: string | undefined, aiSettings: AiSettings): string | null => {
      if (!commitHash) return null;
      const key = getStoryCacheKey(repoName, commitHash, aiSettings);
      return storyCacheRef.current[key]?.text || null;
    },
    [getStoryCacheKey]
  );

  const initEngine = useCallback(async () => {
    if (engineRef.current) return engineRef.current;

    if (webGpuAvailable === false) {
      setProgressText(webGpuReason || 'WebGPU unavailable.');
      return null;
    }

    const initProgressCallback = (report: InitProgressReport) => {
      setProgressText(report.text);
    };

    try {
      setProgressText('Initializing WebGPU Engine...');
      const newEngine = await CreateMLCEngine(WEBLLM_MODEL, {
        initProgressCallback,
      });
      engineRef.current = newEngine;
      setEngine(newEngine);
      setProgressText('');
      return newEngine;
    } catch (e) {
      console.error(e);
      setProgressText('Failed to load WebGPU model. Try Ollama or an OpenAI-compatible endpoint.');
      return null;
    }
  }, [webGpuAvailable, webGpuReason]);

  const generateStory = useCallback(
    async ({
      commits,
      targetIdx,
      repoName,
      aiSettings,
      onUpdate,
      forceRefresh = false,
    }: GenerateStoryParams) => {
      const targetCommit = commits[targetIdx];
      if (!targetCommit) return;

      const cacheKey = getStoryCacheKey(repoName, targetCommit.hash, aiSettings);
      if (!forceRefresh && storyCacheRef.current[cacheKey]?.text) {
        onUpdate(storyCacheRef.current[cacheKey].text, true);
        return;
      }

      const systemPrompt =
        'You are an expert software architect analyzing codebase evolution. Keep responses concise, accurate, and focused on architecture and features.';
      const userPrompt = buildEraPrompt(commits, targetIdx, repoName);

      if (aiSettings.provider === 'ollama' || aiSettings.provider === 'openai') {
        setIsGenerating(true);
        setProgressText(
          aiSettings.provider === 'ollama'
            ? `Querying Ollama (${aiSettings.ollamaModel})...`
            : `Querying API (${aiSettings.openaiModel})...`
        );
        try {
          const res = await fetch('/api/ai/story', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: aiSettings.provider,
              baseUrl:
                aiSettings.provider === 'ollama' ? aiSettings.ollamaUrl : aiSettings.openaiUrl,
              model:
                aiSettings.provider === 'ollama' ? aiSettings.ollamaModel : aiSettings.openaiModel,
              apiKey: aiSettings.provider === 'openai' ? aiSettings.openaiKey : '',
              systemPrompt,
              userPrompt,
            }),
          });
          const data = await res.json();
          if (!res.ok || data.error) {
            setProgressText('');
            onUpdate(`AI Error: ${data.error || res.statusText}`, false);
            return;
          }
          const text = String(data.content || '').trim() || 'Empty response from AI endpoint.';
          storyCacheRef.current[cacheKey] = { text, updatedAt: Date.now() };
          saveStoryCache(storyCacheRef.current);
          setProgressText('');
          onUpdate(text, false);
        } catch {
          setProgressText('');
          onUpdate('Network error contacting AI endpoint.', false);
        } finally {
          setIsGenerating(false);
        }
        return;
      }

      // Browser WebGPU provider
      let activeEngine = engineRef.current;
      if (!activeEngine) {
        activeEngine = await initEngine();
        if (!activeEngine) {
          onUpdate(webGpuReason || 'Failed to initialize WebGPU Engine.', false);
          return;
        }
      }

      setIsGenerating(true);
      try {
        const chunks = await activeEngine.chat.completions.create({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.7,
          stream: true,
        });

        let fullText = '';
        for await (const chunk of chunks) {
          fullText += chunk.choices[0]?.delta.content || '';
          onUpdate(fullText, false);
        }
        if (fullText.trim()) {
          storyCacheRef.current[cacheKey] = { text: fullText, updatedAt: Date.now() };
          saveStoryCache(storyCacheRef.current);
        }
      } catch (e) {
        console.error(e);
        onUpdate('Error generating story with WebGPU.', false);
      } finally {
        setIsGenerating(false);
      }
    },
    [getStoryCacheKey, initEngine, webGpuReason]
  );

  return {
    engine,
    progressText,
    isGenerating,
    webGpuAvailable,
    webGpuReason,
    getCachedStory,
    generateStory,
  };
}
