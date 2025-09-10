import React, { useState } from 'react'
import Navbar from '../components/Navbar'
import Select from 'react-select';
import { BsStars } from 'react-icons/bs';
import { HiOutlineCode } from 'react-icons/hi';
import Editor from '@monaco-editor/react';
import { IoCloseSharp, IoCopy } from 'react-icons/io5';
import { PiExportBold } from 'react-icons/pi';
import { ImNewTab } from 'react-icons/im';
import { FiRefreshCcw } from 'react-icons/fi';
import { GoogleGenerativeAI } from "@google/generative-ai";
import { ClipLoader } from 'react-spinners';
import { toast } from 'react-toastify';

const Home = () => {

  // ✅ Fixed typos in options
  const options = [
    { value: 'html-css', label: 'HTML + CSS' },
    { value: 'html-tailwind', label: 'HTML + Tailwind CSS' },
    { value: 'html-bootstrap', label: 'HTML + Bootstrap' },
    { value: 'html-css-js', label: 'HTML + CSS + JS' },
    { value: 'html-tailwind-bootstrap', label: 'HTML + Tailwind + Bootstrap' },
  ];

  const [outputScreen, setOutputScreen] = useState(false);
  const [tab, setTab] = useState(1);
  const [prompt, setPrompt] = useState("");
  const [frameWork, setFrameWork] = useState(options[0]);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [isNewTabOpen, setIsNewTabOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastRequestTime, setLastRequestTime] = useState(0);
  const [rateLimitHit, setRateLimitHit] = useState(false);

  // ✅ Extract code safely
  function extractCode(response) {
    const match = response.match(/```(?:\w+)?\n?([\s\S]*?)```/);
    return match ? match[1].trim() : response.trim();
  }

  // ✅ API Key handling - get the key safely
  const getApiKey = () => {
    // First try environment variable
    const envApiKey = import.meta.env.VITE_GEMINI_API_KEY;
    // Fallback to hardcoded key
    const fallbackApiKey = "AIzaSyDhGpMj0fCEyCw2tvY6-BB3Ey3wY7cSUvM";
    
    console.log('Environment variables:', import.meta.env);
    console.log('Environment API Key:', envApiKey ? `Found (${envApiKey.slice(0, 10)}...)` : 'Not found');
    
    const apiKey = envApiKey || fallbackApiKey;
    console.log('Final API Key:', apiKey ? `Using (${apiKey.slice(0, 10)}...)` : 'Missing');
    
    return apiKey;
  };

  // ✅ Helper function to wait/delay
  const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  // ✅ Check rate limiting
  const checkRateLimit = () => {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    const minInterval = 6000; // 6 seconds between requests (10 requests per minute = 6 seconds apart)
    
    if (timeSinceLastRequest < minInterval) {
      const waitTime = Math.ceil((minInterval - timeSinceLastRequest) / 1000);
      toast.warning(`Please wait ${waitTime} seconds before making another request to avoid rate limits.`);
      return false;
    }
    return true;
  };

  // ✅ Generate code with rate limiting and retry
  async function getResponse() {
    if (!prompt.trim()) return toast.error("Please describe your component first");
    
    // Check rate limiting
    if (!checkRateLimit()) {
      return;
    }

    try {
      setLoading(true);
      setRateLimitHit(false);
      setLastRequestTime(Date.now());
      
      const apiKey = getApiKey();
      if (!apiKey) {
        toast.error("API key is missing. Please check your configuration.");
        setLoading(false);
        return;
      }
      
      // Create GoogleGenerativeAI instance
      console.log('Attempting to create GoogleGenerativeAI with key:', apiKey.slice(0, 10) + '...');
      const genAI = new GoogleGenerativeAI(apiKey);
      
      // Try multiple models in order of preference (best rate limits first)
      const modelOptions = [
        { name: "gemini-2.5-flash", limits: "10 RPM, 250 RPD" },
        { name: "gemini-2.5-flash-lite", limits: "15 RPM, 1000 RPD" },
        { name: "gemini-1.5-flash", limits: "15 RPM, 50 RPD" },
        { name: "gemini-1.5-pro", limits: "15 RPM, 50 RPD" }
      ];
      
      let model = null;
      let selectedModel = null;
      
      for (const modelOption of modelOptions) {
        try {
          console.log(`Trying model: ${modelOption.name} (${modelOption.limits})`);
          model = genAI.getGenerativeModel({ model: modelOption.name });
          selectedModel = modelOption;
          console.log(`Successfully created model: ${modelOption.name}`);
          break;
        } catch (error) {
          console.log(`Model ${modelOption.name} failed during creation:`, error.message);
          continue;
        }
      }
      
      if (!model) {
        throw new Error("No available model could be created");
      }
      
      const prompt_text = `
     You are an experienced programmer with expertise in web development and UI/UX design. You create modern, animated, and fully responsive UI components. You are highly skilled in HTML, CSS, Tailwind CSS, Bootstrap, JavaScript, React, Next.js, Vue.js, Angular, and more.

Now, generate a UI component for: ${prompt}  
Framework to use: ${frameWork.value}  

Requirements:  
- The code must be clean, well-structured, and easy to understand.  
- Optimize for SEO where applicable.  
- Focus on creating a modern, animated, and responsive UI design.  
- Include high-quality hover effects, shadows, animations, colors, and typography.  
- Return ONLY the code, formatted properly in **Markdown fenced code blocks**.  
- Do NOT include explanations, text, comments, or anything else besides the code.  
- And give the whole code in a single HTML file.
      `;
      
      // Attempt generation with retry logic and model fallback
      let result = null;
      let attempts = 0;
      const maxAttempts = 3;
      
      for (let modelIndex = 0; modelIndex < modelOptions.length; modelIndex++) {
        const currentModel = modelOptions[modelIndex];
        attempts = 0;
        
        while (attempts < maxAttempts) {
          try {
            console.log(`Attempt ${attempts + 1}/${maxAttempts} with ${currentModel.name}`);
            
            // Create fresh model instance for this attempt
            const attemptModel = genAI.getGenerativeModel({ model: currentModel.name });
            result = await attemptModel.generateContent(prompt_text);
            
            console.log(`Success with ${currentModel.name} on attempt ${attempts + 1}`);
            toast.success(`Generated with ${currentModel.name}`, { autoClose: 2000 });
            break; // Success - exit retry loop
            
          } catch (error) {
            attempts++;
            console.log(`${currentModel.name} attempt ${attempts} failed:`, error.message);
            
            if (error.message.includes('503') || error.message.includes('overloaded')) {
              if (attempts < maxAttempts) {
                const retryDelay = Math.pow(2, attempts) * 1000; // Exponential backoff: 2s, 4s, 8s
                console.log(`Model overloaded, retrying in ${retryDelay/1000} seconds...`);
                toast.info(`${currentModel.name} overloaded, retrying in ${retryDelay/1000}s...`, { autoClose: retryDelay });
                await delay(retryDelay);
              } else {
                console.log(`${currentModel.name} failed after ${maxAttempts} attempts, trying next model...`);
                break; // Try next model
              }
            } else {
              // Non-overload error, try next model immediately
              console.log(`${currentModel.name} failed with non-overload error, trying next model...`);
              break;
            }
          }
        }
        
        if (result) break; // Success - exit model loop
      }
      
      if (!result) {
        throw new Error("All models failed after multiple attempts");
      }
      
      const response = await result.response;
      const text = response.text();

      setCode(extractCode(text));
      setOutputScreen(true);
    } catch (error) {
      console.error('Full error:', error);
      
      if (error.message.includes('429') || error.message.includes('quota') || error.message.includes('rate limit')) {
        setRateLimitHit(true);
        const retryDelay = error.message.match(/retryDelay.*?(\d+)s/) ? parseInt(error.message.match(/retryDelay.*?(\d+)s/)[1]) : 60;
        toast.error(
          <div>
            <strong>Rate limit exceeded!</strong><br/>
            <small>Free tier limits: 10 requests/minute, 250 requests/day</small><br/>
            <small>Please wait {retryDelay} seconds before trying again.</small><br/>
            <small>💡 Tip: Upgrade to paid tier for higher limits!</small>
          </div>, 
          { autoClose: 10000 }
        );
      } else if (error.message.includes('503') || error.message.includes('overloaded')) {
        toast.error(
          <div>
            <strong>All models are currently overloaded</strong><br/>
            <small>This happens during peak usage times on the free tier.</small><br/>
            <small>🔄 We tried multiple models with automatic retries.</small><br/>
            <small>💡 Try again in a few minutes or upgrade to paid tier for better availability!</small>
          </div>, 
          { autoClose: 12000 }
        );
      } else if (error.message.includes('404') || error.message.includes('not found')) {
        toast.error("Model not available. Tried multiple fallback models.");
      } else if (error.message.includes('API key')) {
        toast.error("API key issue. Please check your configuration.");
      } else if (error.message.includes('All models failed')) {
        toast.error(
          <div>
            <strong>All available models failed</strong><br/>
            <small>This could be due to high demand or temporary service issues.</small><br/>
            <small>Please try again in a few minutes.</small>
          </div>, 
          { autoClose: 10000 }
        );
      } else {
        toast.error(`Error generating code: ${error.message || 'Unknown error'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  // ✅ Copy Code
  const copyCode = async () => {
    if (!code.trim()) return toast.error("No code to copy");
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copied to clipboard");
    } catch (err) {
      console.error('Failed to copy: ', err);
      toast.error("Failed to copy");
    }
  };

  // ✅ Download Code
  const downnloadFile = () => {
    if (!code.trim()) return toast.error("No code to download");

    const fileName = "GenUI-Code.html"
    const blob = new Blob([code], { type: 'text/plain' });
    let url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("File downloaded");
  };

  return (
    <>
      <Navbar />

      {/* ✅ Better responsive layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 px-6 lg:px-16">
        {/* Left Section */}
        <div className="w-full py-6 rounded-xl bg-[#141319] mt-5 p-5">
          <h3 className='text-[25px] font-semibold sp-text'>AI Component Generator</h3>
          <p className='text-gray-400 mt-2 text-[16px]'>Describe your component and let AI code it for you.</p>

          <p className='text-[15px] font-[700] mt-4'>Framework</p>
          <Select
            className='mt-2'
            options={options}
            value={frameWork}
            styles={{
              control: (base) => ({
                ...base,
                backgroundColor: "#111",
                borderColor: "#333",
                color: "#fff",
                boxShadow: "none",
                "&:hover": { borderColor: "#555" }
              }),
              menu: (base) => ({
                ...base,
                backgroundColor: "#111",
                color: "#fff"
              }),
              option: (base, state) => ({
                ...base,
                backgroundColor: state.isSelected
                  ? "#333"
                  : state.isFocused
                    ? "#222"
                    : "#111",
                color: "#fff",
                "&:active": { backgroundColor: "#444" }
              }),
              singleValue: (base) => ({ ...base, color: "#fff" }),
              placeholder: (base) => ({ ...base, color: "#aaa" }),
              input: (base) => ({ ...base, color: "#fff" })
            }}
            onChange={(selected) => setFrameWork(selected)}
          />

          <p className='text-[15px] font-[700] mt-5'>Describe your component</p>
          <textarea
            onChange={(e) => setPrompt(e.target.value)}
            value={prompt}
            className='w-full min-h-[200px] rounded-xl bg-[#09090B] mt-3 p-3 text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-purple-500 resize-none'
            placeholder="Describe your component in detail and AI will generate it..."
          ></textarea>

          {/* Rate Limit Info */}
          <div className="mt-4 p-3 bg-blue-900/20 border border-blue-600/30 rounded-lg">
            <p className="text-blue-400 text-xs font-semibold mb-1">🤖 Smart Model Selection</p>
            <p className="text-blue-300/80 text-xs">
              Auto-tries: 2.5 Flash → 2.5 Flash-Lite → 1.5 Flash → 1.5 Pro<br/>
              <span className="text-green-300">🔄 Automatic retries with exponential backoff</span><br/>
              <span className="text-yellow-300">⚡ Wait 6+ seconds between requests for best results</span>
            </p>
          </div>

          <div className="flex items-center justify-between mt-3">
            <p className='text-gray-400 text-sm'>Click on generate button to get your code</p>
            <button
              onClick={getResponse}
              disabled={loading || rateLimitHit}
              className={`flex items-center p-3 rounded-lg border-0 px-5 gap-2 transition-all ${
                loading || rateLimitHit 
                  ? 'bg-gray-600 cursor-not-allowed' 
                  : 'bg-gradient-to-r from-purple-400 to-purple-600 hover:opacity-80 hover:scale-105 active:scale-95'
              }`}
            >
              {loading ? <ClipLoader color='white' size={18} /> : <BsStars />}
              {rateLimitHit ? 'Rate Limited' : loading ? 'Generating...' : 'Generate'}
            </button>
          </div>
        </div>

        {/* Right Section */}
        <div className="relative mt-2 w-full h-[80vh] bg-[#141319] rounded-xl overflow-hidden">
          {
            !outputScreen ? (
              <div className="w-full h-full flex items-center flex-col justify-center">
                <div className="p-5 w-[70px] flex items-center justify-center text-[30px] h-[70px] rounded-full bg-gradient-to-r from-purple-400 to-purple-600">
                  <HiOutlineCode />
                </div>
                <p className='text-[16px] text-gray-400 mt-3'>Your component & code will appear here.</p>
              </div>
            ) : (
              <>
                {/* Tabs */}
                <div className="bg-[#17171C] w-full h-[50px] flex items-center gap-3 px-3">
                  <button
                    onClick={() => setTab(1)}
                    className={`w-1/2 py-2 rounded-lg transition-all ${tab === 1 ? "bg-purple-600 text-white" : "bg-zinc-800 text-gray-300"}`}
                  >
                    Code
                  </button>
                  <button
                    onClick={() => setTab(2)}
                    className={`w-1/2 py-2 rounded-lg transition-all ${tab === 2 ? "bg-purple-600 text-white" : "bg-zinc-800 text-gray-300"}`}
                  >
                    Preview
                  </button>
                </div>

                {/* Toolbar */}
                <div className="bg-[#17171C] w-full h-[50px] flex items-center justify-between px-4">
                  <p className='font-bold text-gray-200'>Code Editor</p>
                  <div className="flex items-center gap-2">
                    {tab === 1 ? (
                      <>
                        <button onClick={copyCode} className="w-10 h-10 rounded-xl border border-zinc-800 flex items-center justify-center hover:bg-[#333]"><IoCopy /></button>
                        <button onClick={downnloadFile} className="w-10 h-10 rounded-xl border border-zinc-800 flex items-center justify-center hover:bg-[#333]"><PiExportBold /></button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => setIsNewTabOpen(true)} className="w-10 h-10 rounded-xl border border-zinc-800 flex items-center justify-center hover:bg-[#333]"><ImNewTab /></button>
                        <button onClick={() => setRefreshKey(prev => prev + 1)} className="w-10 h-10 rounded-xl border border-zinc-800 flex items-center justify-center hover:bg-[#333]"><FiRefreshCcw /></button>
                      </>
                    )}
                  </div>
                </div>

                {/* Editor / Preview */}
                <div className="h-full">
                  {tab === 1 ? (
                    <Editor value={code} height="100%" theme='vs-dark' language="html" />
                  ) : (
                    <iframe key={refreshKey} srcDoc={code} className="w-full h-full bg-white text-black"></iframe>
                  )}
                </div>
              </>
            )
          }
        </div>
      </div>

      {/* ✅ Fullscreen Preview Overlay */}
      {isNewTabOpen && (
        <div className="absolute inset-0 bg-white w-screen h-screen overflow-auto">
          <div className="text-black w-full h-[60px] flex items-center justify-between px-5 bg-gray-100">
            <p className='font-bold'>Preview</p>
            <button onClick={() => setIsNewTabOpen(false)} className="w-10 h-10 rounded-xl border border-zinc-300 flex items-center justify-center hover:bg-gray-200">
              <IoCloseSharp />
            </button>
          </div>
          <iframe srcDoc={code} className="w-full h-[calc(100vh-60px)]"></iframe>
        </div>
      )}
    </>
  )
}

export default Home
