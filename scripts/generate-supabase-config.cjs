
/**
 * ============================================================
 * NAD INNOVATIONS
 * SUPABASE CONFIGURATION GENERATOR
 * ============================================================
 */

const dotenv = require('dotenv');
const fs = require('node:fs');
const path = require('node:path');

// Load environment variables
dotenv.config({
    path: path.resolve(process.cwd(), '.env')
});

// Read Supabase credentials
const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

// Validate configuration
if (!supabaseUrl || !publishableKey) {
    throw new Error(
        'Missing Supabase configuration. Check your .env file.'
    );
}

// Generate Angular configuration
const config = `
/**
 * NAD INNOVATIONS
 * Generated Supabase Configuration
 */

export const supabaseConfig = {
  url: ${JSON.stringify(supabaseUrl)},
  publishableKey: ${JSON.stringify(publishableKey)},
} as const;
`;

// Output file
const outputPath = path.resolve(
    process.cwd(),
    'src/app/core/config/supabase.config.ts'
);

// Create directory if necessary
fs.mkdirSync(path.dirname(outputPath), {
    recursive: true
});

// Write configuration
fs.writeFileSync(outputPath, config.trim() + '\n', 'utf8');

console.log('Supabase configuration generated successfully.');