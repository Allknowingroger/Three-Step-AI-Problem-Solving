import { GoogleGenAI, Type } from "@google/genai";

// --- STATE ---
interface Step2Item {
  id: number;
  text: string;
  confidence: number;
  question: string;
}

let problemDescription = '';
let step1Items: string[] = [];
let step2Items: Step2Item[] = [];
let ai: GoogleGenAI;

// --- DOM ELEMENTS ---
const loader = document.getElementById('loader') as HTMLDivElement;
const problemPanel = document.getElementById('problem-panel') as HTMLDivElement;
const step1Panel = document.getElementById('step1-panel') as HTMLDivElement;
const step2Panel = document.getElementById('step2-panel') as HTMLDivElement;
const step3Panel = document.getElementById('step3-panel') as HTMLDivElement;

const problemInput = document.getElementById('problem-input') as HTMLTextAreaElement;
const startBtn = document.getElementById('start-btn') as HTMLButtonElement;

const s1List = document.getElementById('s1-list') as HTMLUListElement;
const s1Input = document.getElementById('s1-input') as HTMLInputElement;
const s1AddBtn = document.getElementById('s1-add-btn') as HTMLButtonElement;
const s1AiBtn = document.getElementById('s1-ai-btn') as HTMLButtonElement;
const s1NextBtn = document.getElementById('s1-next-btn') as HTMLButtonElement;

const s2List = document.getElementById('s2-list') as HTMLUListElement;
const s2AiBtn = document.getElementById('s2-ai-btn') as HTMLButtonElement;
const s2NextBtn = document.getElementById('s2-next-btn') as HTMLButtonElement;

const solutionOutput = document.getElementById('solution-output') as HTMLDivElement;
const startOverBtn = document.getElementById('start-over-btn') as HTMLButtonElement;


// --- RENDER FUNCTIONS ---
function renderS1List() {
  s1List.innerHTML = '';
  step1Items.forEach((item, index) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span>${item}</span>
      <button data-index="${index}" title="Remove item">&times;</button>
    `;
    s1List.appendChild(li);
  });
  s1NextBtn.disabled = step1Items.length === 0;
}

function renderS2List() {
    s2List.innerHTML = '';
    step2Items.forEach(item => {
        const li = document.createElement('li');
        li.dataset.id = item.id.toString();
        li.innerHTML = `
            <div class="s2-item-header">${item.text}</div>
            <div class="s2-item-controls">
                <label>
                    <span>Confidence Score: <span class="s2-item-confidence-value">${item.confidence}</span>/100</span>
                    <input type="range" min="0" max="100" value="${item.confidence}" class="confidence-slider">
                </label>
            </div>
            <label>
                <span>Guiding Question:</span>
                <textarea rows="2" class="question-input" placeholder="Frame a question...">${item.question}</textarea>
            </label>
        `;
        s2List.appendChild(li);
    });
}


// --- UI CONTROL ---
function showLoader(show: boolean) {
  loader.classList.toggle('hidden', !show);
}

function showPanel(panel: HTMLElement) {
    [problemPanel, step1Panel, step2Panel, step3Panel].forEach(p => p.classList.add('hidden'));
    panel.classList.remove('hidden');
}


// --- API CALLS ---
async function getAIStep1Items() {
    showLoader(true);
    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: `For the problem "${problemDescription}", identify key principles, components, and potential issues.`,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        items: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING }
                        }
                    }
                }
            }
        });
        const json = JSON.parse(response.text);
        if (json.items && Array.isArray(json.items)) {
            step1Items = [...new Set([...step1Items, ...json.items])]; // Avoid duplicates
            renderS1List();
        }
    } catch (error) {
        console.error("AI Step 1 Error:", error);
        alert("An error occurred while getting AI suggestions. Please try again.");
    } finally {
        showLoader(false);
    }
}

async function getAIStep2Questions() {
    showLoader(true);
    try {
        const questionPromises = step2Items.map(item =>
            ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: `For the issue "${item.text}" in the context of the problem "${problemDescription}", create a single, concise question to guide problem-solving. Return only the question text.`,
            }).then(response => response.text.trim())
        );

        const questions = await Promise.all(questionPromises);
        questions.forEach((q, index) => {
            step2Items[index].question = q.replace(/^"|"$/g, ''); // Remove surrounding quotes if any
        });
        renderS2List();

    } catch (error) {
        console.error("AI Step 2 Error:", error);
        alert("An error occurred while auto-framing questions. Please try again.");
    } finally {
        showLoader(false);
    }
}

async function getAISolution() {
    showLoader(true);
    solutionOutput.textContent = '';
    try {
        const context = step2Items.map(item =>
            `- Issue: ${item.text}\n  - Confidence: ${item.confidence}/100\n  - Guiding Question: ${item.question}`
        ).join('\n');

        const prompt = `You are an expert problem-solving AI.
Problem: ${problemDescription}

Analysis Data:
${context}

Based on the user's breakdown, provide a comprehensive analysis and a step-by-step solution.`;

        const responseStream = await ai.models.generateContentStream({
            model: "gemini-2.5-flash",
            contents: prompt,
        });

        for await (const chunk of responseStream) {
            solutionOutput.textContent += chunk.text;
        }

    } catch (error) {
        console.error("AI Step 3 Error:", error);
        solutionOutput.textContent = "An error occurred while generating the solution. Please try again.";
    } finally {
        showLoader(false);
    }
}

// --- EVENT HANDLERS ---
function handleStart() {
    problemDescription = problemInput.value.trim();
    if (!problemDescription) {
        alert('Please describe your problem first.');
        return;
    }
    showPanel(step1Panel);
}

function handleS1Add() {
    const newItem = s1Input.value.trim();
    if (newItem && !step1Items.includes(newItem)) {
        step1Items.push(newItem);
        renderS1List();
        s1Input.value = '';
        s1Input.focus();
    }
}

function handleS1ListClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.tagName === 'BUTTON') {
        const index = parseInt(target.dataset.index!, 10);
        step1Items.splice(index, 1);
        renderS1List();
    }
}

function handleS1Next() {
    step2Items = step1Items.map((text, i) => ({
        id: i,
        text,
        confidence: 50,
        question: ''
    }));
    renderS2List();
    showPanel(step2Panel);
}

function handleS2ListUpdate(e: Event) {
    const target = e.target as HTMLElement;
    const li = target.closest('li');
    if (!li) return;

    const id = parseInt(li.dataset.id!, 10);
    const item = step2Items.find(i => i.id === id);
    if (!item) return;

    if (target.classList.contains('confidence-slider')) {
        const value = parseInt((target as HTMLInputElement).value, 10);
        item.confidence = value;
        const valueEl = li.querySelector('.s2-item-confidence-value');
        if (valueEl) valueEl.textContent = value.toString();
    } else if (target.classList.contains('question-input')) {
        item.question = (target as HTMLTextAreaElement).value;
    }
}

function handleS2Next() {
    showPanel(step3Panel);
    getAISolution();
}

function handleStartOver() {
    problemDescription = '';
    step1Items = [];
    step2Items = [];
    problemInput.value = '';
    s1List.innerHTML = '';
    s2List.innerHTML = '';
    solutionOutput.textContent = '';
    s1NextBtn.disabled = true;
    showPanel(problemPanel);
}


// --- INITIALIZATION ---
function init() {
    if (!process.env.API_KEY) {
        document.body.style.backgroundColor = '#f8f9fa';
        document.body.innerHTML = `
            <div style="background: #ffffff; border: 1px solid #dadce0; padding: 2rem; border-radius: 8px; text-align: center; color: #202124; margin: auto; max-width: 500px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                <h1>Configuration Error</h1>
                <p style="color: #5f6368;">API key is missing. Please ensure it is configured correctly in the environment.</p>
            </div>
        `;
        return;
    }
    ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    startBtn.addEventListener('click', handleStart);
    s1AddBtn.addEventListener('click', handleS1Add);
    s1Input.addEventListener('keydown', (e) => e.key === 'Enter' && handleS1Add());
    s1List.addEventListener('click', handleS1ListClick);
    s1AiBtn.addEventListener('click', getAIStep1Items);
    s1NextBtn.addEventListener('click', handleS1Next);

    s2List.addEventListener('input', handleS2ListUpdate);
    s2AiBtn.addEventListener('click', getAIStep2Questions);
    s2NextBtn.addEventListener('click', handleS2Next);

    startOverBtn.addEventListener('click', handleStartOver);

    showPanel(problemPanel);
}

init();