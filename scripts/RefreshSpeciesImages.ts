import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import Papa from "papaparse";

function readSpeciesCodes(file: string): string[] {
  const codes = fs.readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line) => line.split("#", 1)[0]?.trim() ?? "")
    .filter(Boolean);
  const uniqueCodes = [...new Set(codes)];
  if (!uniqueCodes.length) throw new Error(`${file} does not contain any species codes.`);
  return uniqueCodes;
}

function readCsvSpeciesCodes(file: string): Set<string> {
  const parsed = Papa.parse<Record<string, string>>(fs.readFileSync(file, "utf8"), {
    header: true,
    skipEmptyLines: true,
  });
  if (parsed.errors.length) throw new Error(parsed.errors[0].message);

  const columns = (parsed.meta.fields ?? []).map((name) => ({
    name,
    normalized: name.trim().toLowerCase().replace(/ /g, "_"),
  }));
  const codeColumn = columns.find(({ normalized }) =>
    normalized === "species_code" || normalized === "speciescode",
  )?.name;
  const scientificNameColumn = columns.find(({ normalized }) =>
    normalized === "scientific_name" || normalized === "sciname",
  )?.name;
  if (!codeColumn || !scientificNameColumn) {
    throw new Error("CSV must have species_code and scientific_name columns.");
  }

  return new Set(parsed.data
    .map((row) => row[codeColumn]?.trim())
    .filter((code): code is string => Boolean(code)));
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { help: { type: "boolean", short: "h", default: false } },
  });
  if (values.help) {
    console.log("Usage: npm run images:refresh -- species.csv species-codes.txt");
    console.log("The text file must contain one eBird species code per line.");
    return;
  }
  if (positionals.length !== 2 || !positionals[0] || !positionals[1]) {
    throw new Error("Usage: npm run images:refresh -- species.csv species-codes.txt");
  }

  const speciesCsv = path.resolve(positionals[0]);
  const speciesList = path.resolve(positionals[1]);
  const codes = readSpeciesCodes(speciesList);
  const knownCodes = readCsvSpeciesCodes(speciesCsv);
  const unknownCodes = codes.filter((code) => !knownCodes.has(code));
  if (unknownCodes.length) {
    throw new Error(`Species codes not found in ${speciesCsv}: ${unknownCodes.join(", ")}`);
  }

  const importer = path.join(path.dirname(fileURLToPath(import.meta.url)), "GetInatImages.ts");
  const reportDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "lifer-image-refresh-"));
  const failedCodes: string[] = [];

  try {
    for (const [index, code] of codes.entries()) {
      console.log(`\n[${index + 1}/${codes.length}] Refreshing ${code}`);
      const result = spawnSync(
        process.execPath,
        [
          "--import",
          "tsx",
          importer,
          speciesCsv,
          "--refresh-species",
          code,
          "--report",
          path.join(reportDirectory, `${index}.csv`),
        ],
        { stdio: "inherit", env: process.env },
      );

      if (result.error) {
        console.error(`Could not start refresh for ${code}: ${result.error.message}`);
        failedCodes.push(code);
      } else if (result.status !== 0) {
        console.error(`Refresh failed for ${code}${result.signal ? ` (${result.signal})` : ""}.`);
        failedCodes.push(code);
      }
    }
  } finally {
    fs.rmSync(reportDirectory, { recursive: true, force: true });
  }

  if (failedCodes.length) {
    throw new Error(`Refresh failed for ${failedCodes.join(", ")}.`);
  }
  console.log(`\nRefreshed photos for ${codes.length} species.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
