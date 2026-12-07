// Vercel entry: vercel.json rewrites every /api/* request here.
import { handle } from '../lib/app.js';
export default function handler(req, res) { return handle(req, res); }
