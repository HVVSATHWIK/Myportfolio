// The places on the island. `angle` is the position around the centre, in degrees.
export const STOPS = [
  {
    id: 'dojo', angle: 38, name: 'Robo-Dojo', stack: 'TypeScript, React, Three.js',
    text: 'Train a robot to fight, then fight it yourself. The learning code is written from scratch, with no machine learning library. Your guide on this island is one of its fighters.',
    links: [['Play it', 'https://rl-playground-gamma.vercel.app/'], ['View the code', 'https://github.com/HVVSATHWIK/RL-Playground']],
  },
  {
    id: 'farm', angle: 108, name: 'AgriResolve AI', stack: 'TypeScript, React, Express, Gemini',
    text: 'Photograph a leaf and find out if the crop is sick. One AI agent argues that it is, another argues that it isn’t, and a third decides. Works in ten languages.',
    links: [['Open the app', 'https://agri-resolve-ai.vercel.app/'], ['View the code', 'https://github.com/HVVSATHWIK/AgriResolve-AI']],
  },
  {
    id: 'library', angle: 182, name: 'LitasDark', stack: 'TypeScript, React, pdf-lib',
    text: 'It turns bright PDFs dark for reading at night, which is why the lights just went out. Seven more PDF tools come with it, and your files never leave your browser.',
    links: [['Use it', 'https://litasdark.vercel.app/'], ['View the code', 'https://github.com/HVVSATHWIK/DarkPDFConverter']],
  },
  {
    id: 'city', angle: 252, name: 'SmartCity', stack: 'TypeScript, React, Three.js',
    text: 'A 3D city in the browser with traffic, traffic lights and air quality. It can load real streets from OpenStreetMap.',
    links: [['View the code', 'https://github.com/HVVSATHWIK/SmartCity']],
  },
  {
    id: 'factory', angle: 324, name: 'NetMonit', stack: 'TypeScript, React, Three.js',
    text: 'Watches over a factory’s network, spots faults and traces them back to the machine that caused them. It runs on simulated data.',
    links: [['Open the demo', 'https://netmonit-aa2cd.web.app/'], ['View the code', 'https://github.com/HVVSATHWIK/Network-Health-Monitor']],
  },
];
