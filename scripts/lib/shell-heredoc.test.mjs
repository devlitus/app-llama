import { test } from "node:test";
import assert from "node:assert/strict";
import { stripDataHeredocs } from "./shell-heredoc.mjs";

test("heredoc_cat_se_despoja", () => {
  const command =
    "cat > /tmp/pr.md <<'EOF'\nusa node scripts/memory.mjs y docs/memory/\nrm -rf docs/memory\nEOF\ngh pr create --body-file /tmp/pr.md";
  assert.equal(stripDataHeredocs(command), "cat > /tmp/pr.md  \ngh pr create --body-file /tmp/pr.md");
});

test("heredoc_comillas_dobles_y_guion", () =>
  assert.equal(stripDataHeredocs('cat <<-"FIN" > x\n\tdato\n\tFIN\nls'), "cat   > x\nls"));

test("heredoc_varios_cat", () =>
  assert.equal(stripDataHeredocs("cat > a <<'A'\nx\nA\ncat > b <<'B'\ny\nB"), "cat > a  \ncat > b  "));

test("heredoc_gh_body_file_stdin_se_despoja", () =>
  assert.equal(
    stripDataHeredocs("gh issue create --title t --body-file - <<'EOF'\n`x`\nEOF"),
    "gh issue create --title t --body-file -  ",
  ));

test("heredoc_sustitucion_de_cat_en_commit_se_despoja", () =>
  assert.equal(stripDataHeredocs(`git commit -m "$(cat <<'EOF'\n\`x\`\nEOF\n)"`), 'git commit -m ""'));

test("heredoc_sustitucion_con_otro_consumidor_intacta", () => {
  const commands = [
    `eval "$(cat <<'EOF'\nx\nEOF\n)"`,
    `echo "$(cat <<'EOF'\nx\nEOF\n)" | bash`,
    `git commit -m "$(cat <<'EOF'\nx\nEOF\nrm y\nEOF\n)"`,
    `git commit -m "$(cat <<'EOF'\nx\nEOF\n)"; rm y`,
  ];
  for (const command of commands) assert.equal(stripDataHeredocs(command), command, command);
});

test("heredoc_gh_con_otra_lectura_intacto", () =>
  assert.equal(stripDataHeredocs("gh api x --input - <<'EOF'\nx\nEOF"), "gh api x --input - <<'EOF'\nx\nEOF"));

test("heredoc_sin_heredoc_igual", () => assert.equal(stripDataHeredocs("ls -la"), "ls -la"));

test("heredoc_no_datos_intacto", () => {
  const commands = [
    "cat <<EOF\n$(rm -rf docs/memory)\nEOF",
    "bash <<'EOF'\nrm -rf docs/memory\nEOF",
    "cat <<'EOF' | sh\nrm x\nEOF",
    "cat <<'EOF' && sh\nrm x\nEOF",
    "cat <<'EOF'\nrm x",
    "cat >'<<'EOF''\nrm -rf docs/memory\nEOF",
    "echo 'a\ncat <<'EOF'\n' ; rm -rf docs/memory ; echo '\nEOF\n'",
    "cat <<'A' <<'B'\nx\nA\ny\nB",
    "cat <<'EOF'\r\nx\r\nEOF\r\n",
    "git apply <<'EOF'\n--- a/docs/memory/long/errores.md\nEOF",
  ];
  for (const command of commands) assert.equal(stripDataHeredocs(command), command, command);
});

test("heredoc_cabecera_sospechosa_intacta", () => {
  const commands = [
    "ls; cat <<'EOF'\nrm x\nEOF",
    "echo a # <<'EOF'\nrm x\nEOF",
    "echo 'a\ncat <<'EOF'\nrm x\nEOF",
    "ls \\\ncat <<'EOF'\nrm x\nEOF",
    "echo a |\ncat <<'EOF'\nrm x\nEOF",
    "cat <<<'EOF'\nrm x\nEOF",
    "cat <<'EOF'\nrm x\nEOF ",
    "cat <<'EOF'\nrm x\n\tEOF",
    "cat <<'EOF' |\necho EJECUTADO\nEOF\nsh",
    "cat <<'EOF' |&\necho EJECUTADO\nEOF\nsh",
    "cat <<'EOF' 2>&1 |\necho EJECUTADO\nEOF\nsh",
  ];
  for (const command of commands) assert.equal(stripDataHeredocs(command), command, command);
});

test("heredoc_tras_cd_y_and_se_despoja", () =>
  assert.equal(
    stripDataHeredocs("cd /tmp && cat > /tmp/b.md <<'EOF'\nusa `git push origin main`\nEOF\ngh pr create --title x --body-file /tmp/b.md"),
    "cd /tmp && cat > /tmp/b.md  \ngh pr create --title x --body-file /tmp/b.md",
  ));

test("heredoc_tras_cd_sin_linea_siguiente", () =>
  assert.equal(stripDataHeredocs("cd /tmp && cat > /tmp/b.md <<'EOF'\n`x`\nEOF"), "cd /tmp && cat > /tmp/b.md  "));

test("heredoc_tras_varios_and_y_gh_stdin", () =>
  assert.equal(
    stripDataHeredocs("cd /tmp && ls && gh issue create --title t --body-file - <<'EOF'\n`x`\nEOF"),
    "cd /tmp && ls && gh issue create --title t --body-file -  ",
  ));

test("heredoc_prefijo_encadenado_no_datos_intacto", () => {
  const commands = [
    "cd x && bash <<'EOF'\ngit push origin main\nEOF",
    "cd x && cat <<'EOF' | sh\nrm x\nEOF",
    "cd x && cat <<'EOF' && sh\nrm x\nEOF",
    "sh <<X && cat <<'EOF'\nrm x\nEOF\nX",
    `echo "a && cat <<'EOF'\nrm x\nEOF\n"`,
    "cd x || cat <<'EOF'\nrm x\nEOF",
    "ls; cat <<'EOF'\nrm x\nEOF",
  ];
  for (const command of commands) assert.equal(stripDataHeredocs(command), command, command);
});
