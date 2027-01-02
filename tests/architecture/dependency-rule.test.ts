
//Архитектурные тесты LINER Web Backend для контроля Dependency Rule и независимости слоёв.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const sourceRoot = fileURLToPath(
  new URL("../../src/", import.meta.url),
);

//Допустимые направления внутренних зависимостей.
const allowedDependencies: Record<string, readonly string[]> = {
  domain: ["domain"],

  application: ["domain", "application"],

  infrastructure: [
    "domain",
    "application",
    "infrastructure",
  ],

  presentation: [
    "domain",
    "application",
    "presentation",
  ],

  composition: [
    "domain",
    "application",
    "infrastructure",
    "presentation",
    "composition",
    "config",
  ],

  config: ["config"],
};

//Рекурсивно получает TypeScript-файлы.
function getTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, {
    withFileTypes: true,
  }).flatMap((entry) => {
    const path = resolve(directory, entry.name);

    if (entry.isDirectory()) {
      return getTypeScriptFiles(path);
    }

    return entry.isFile() && entry.name.endsWith(".ts")
      ? [path]
      : [];
  });
}

//Определяет архитектурный слой файла.
function getLayer(file: string): string {
  return relative(sourceRoot, file).split(sep)[0] ?? "";
}

//Извлекает зависимости через синтаксическое дерево TypeScript.
function getImports(file: string): string[] {
  const sourceFile = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );

  const imports: string[] = [];

  function addImport(node: ts.Node | undefined): void {
    if (node && ts.isStringLiteralLike(node)) {
      imports.push(node.text);
    }
  }

  function visit(node: ts.Node): void {
    //Статические импорты и реэкспорты.
    if (
      ts.isImportDeclaration(node) ||
      ts.isExportDeclaration(node)
    ) {
      addImport(node.moduleSpecifier);
    }

    //TypeScript import("module").Type.
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument)
    ) {
      addImport(node.argument.literal);
    }

    //Динамические import() и require().
    if (ts.isCallExpression(node)) {
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (
          ts.isIdentifier(node.expression) &&
          node.expression.text === "require"
        )
      ) {
        addImport(node.arguments[0]);
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return imports;
}

describe("Clean Architecture", () => {
  //Проверяет соблюдение направлений архитектурных зависимостей.
  it("respects architectural dependency rules", () => {
    const violations: string[] = [];

    const files = getTypeScriptFiles(sourceRoot);

    for (const file of files) {
      const sourceLayer = getLayer(file);

      const allowed = allowedDependencies[sourceLayer];

      const fileName = relative(sourceRoot, file);

      //Точки сборки и запуска приложения.
      if (sourceLayer === "app.ts" || sourceLayer === "server.ts") {
        continue;
      }

      if (!allowed) {
        violations.push(
          `${fileName}: unknown architectural layer`,
        );

        continue;
      }

      for (const imported of getImports(file)) {
        //Проверяем внутренние зависимости проекта.
        if (imported.startsWith(".")) {
          const targetFile = resolve(dirname(file), imported);
          const targetLayer = getLayer(targetFile);

          if (!allowed.includes(targetLayer)) {
            violations.push(
              `${fileName} -> ${imported}: forbidden layer dependency`,
            );
          }

          continue;
        }

        //Внутренние слои не зависят от сторонних библиотек.
        if (
          sourceLayer === "domain" ||
          sourceLayer === "application"
        ) {
          violations.push(
            `${fileName} -> ${imported}: external dependency is forbidden`,
          );
        }

        //DI-контейнер используется только в Composition Root.
        if (
          sourceLayer === "presentation" ||
          sourceLayer === "infrastructure"
        ) {
          if (
            imported === "awilix" ||
            imported.startsWith("awilix/") ||
            imported === "@fastify/awilix" ||
            imported.startsWith("@fastify/awilix/")
          ) {
            violations.push(
              `${fileName} -> ${imported}: DI container dependency is forbidden`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  //Контролирует отсутствие старой директории реализаций сервисов в Application.
  it("does not allow a services directory in Application", () => {
    const applicationServices = resolve(
      sourceRoot,
      "application",
      "services",
    );

    expect(existsSync(applicationServices)).toBe(false);
  });
});
