// Reads a shell command to find its "git push" calls: in which directory each
// one runs and with which arguments. It does not run anything and it is not a
// whole shell: what it cannot know (a variable, a script, an alias) is reported
// as unknown, never guessed.
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";

class Unreadable extends Error {}

const HEREDOC_WORD = /[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|\\?([^\s;&|<>()'"`]+))/y;
const REDIRECTION = /<>|<&|>>|>&|>\||<|>/y;

// Parses a command into nested lists. A list is an array of { pipelines,
// background }; a pipeline is { elements, piped }; an element is { group: list }
// or { words, subs }, where subs are the lists of its command substitutions.
// A word is { text, quoted, dynamic, glob, tilde }.
// Throws Unreadable when a quote or a parenthesis is not closed.
const parse = (text, powershell) => {
  let pos = 0;
  const escape = powershell ? "`" : "\\";

  const newWord = () => ({
    text: "",
    quoted: false,
    dynamic: false,
    glob: false,
    tilde: false,
  });

  // Moves past the body of a heredoc, only when its closing line exists.
  const skipHeredoc = ({ word, dash }, close) => {
    let start = pos;
    while (start < text.length) {
      const newline = text.indexOf("\n", start);
      const end = newline === -1 ? text.length : newline;
      const raw = text.slice(start, end);
      const line = dash ? raw.replace(/^\t+/, "") : raw;
      if (line.replace(/\r$/, "") === word) {
        pos = Math.min(end + 1, text.length);
        return;
      }
      // "EOF)": the closing word right before the end of a substitution.
      if (
        close === ")" &&
        line.startsWith(word) &&
        /^[ \t]*\)/.test(line.slice(word.length))
      ) {
        pos = start + (raw.length - line.length) + word.length;
        return;
      }
      start = end + 1;
    }
  };

  // The text after a "$": a substitution, ${...} or a variable name.
  const readDollar = (word, subs) => {
    word.dynamic = true;
    if (text[pos + 1] === "(") {
      pos += 2;
      subs.push(readList(")"));
      word.text += "$()";
    } else if (text[pos + 1] === "{") {
      const end = text.indexOf("}", pos);
      if (end === -1) {
        throw new Unreadable();
      }
      word.text += text.slice(pos, end + 1);
      pos = end + 1;
    } else {
      word.text += "$";
      pos += 1;
    }
  };

  const readBackticks = (word, subs) => {
    word.dynamic = true;
    word.text += "$()";
    pos += 1;
    subs.push(readList("`"));
  };

  const readSingle = (word, ansi) => {
    word.quoted = true;
    pos += 1;
    while (text[pos] !== "'") {
      if (pos >= text.length) {
        throw new Unreadable();
      }
      if (ansi && text[pos] === "\\") {
        pos += 1;
      }
      word.text += text[pos] ?? "";
      pos += 1;
    }
    pos += 1;
  };

  const readDouble = (word, subs) => {
    word.quoted = true;
    pos += 1;
    while (text[pos] !== '"') {
      if (pos >= text.length) {
        throw new Unreadable();
      }
      const char = text[pos];
      const next = text[pos + 1];
      if (char === escape && (powershell || '$`"\\\n'.includes(next))) {
        word.text += next === "\n" ? "" : (next ?? "");
        pos += 2;
      } else if (char === "$") {
        readDollar(word, subs);
      } else if (char === "`") {
        readBackticks(word, subs);
      } else {
        word.text += char;
        pos += 1;
      }
    }
    pos += 1;
  };

  // Reads up to the closing character (")" or "`"), or to the end of the text.
  const readList = (close) => {
    const list = [];
    let chain = { pipelines: [], background: false };
    let pipeline = { elements: [], piped: false };
    let command = { words: [], subs: [] };
    let word = null;
    let skipNext = false; // the next word is the target of a redirection
    let continues = false; // after "|", "&&" or "||" a newline does not end
    let heredocs = [];

    const isEmpty = () =>
      word === null && command.words.length === 0 && command.subs.length === 0;
    const endWord = () => {
      if (word && !skipNext) {
        command.words.push(word);
      }
      if (word) {
        skipNext = false;
        continues = false;
      }
      word = null;
    };
    const endCommand = () => {
      endWord();
      skipNext = false;
      if (!isEmpty()) {
        pipeline.elements.push(command);
      }
      command = { words: [], subs: [] };
    };
    const endPipeline = () => {
      endCommand();
      if (pipeline.elements.length > 0) {
        chain.pipelines.push(pipeline);
      }
      pipeline = { elements: [], piped: false };
    };
    const endChain = (background) => {
      endPipeline();
      if (chain.pipelines.length > 0) {
        list.push({ ...chain, background });
      }
      chain = { pipelines: [], background: false };
      continues = false;
    };
    const current = () => {
      word ??= newWord();
      return word;
    };

    while (pos < text.length) {
      const char = text[pos];
      const next = text[pos + 1];
      if (char === close) {
        pos += 1;
        endChain(false);
        return list;
      }
      if (char === "\n") {
        pos += 1;
        endWord();
        if (!(continues && isEmpty())) {
          endChain(false);
        }
        for (const heredoc of heredocs) {
          skipHeredoc(heredoc, close);
        }
        heredocs = [];
      } else if (/\s/.test(char)) {
        pos += 1;
        endWord();
      } else if (char === "#" && word === null) {
        const newline = text.indexOf("\n", pos);
        pos = newline === -1 ? text.length : newline;
      } else if (
        powershell &&
        char === "@" &&
        word === null &&
        /^@(['"])\r?\n/.test(text.slice(pos, pos + 4))
      ) {
        // A here-string: @'...'@ or @"..."@.
        const end = text.indexOf(`\n${next}@`, pos + 2);
        if (end === -1) {
          throw new Unreadable();
        }
        current().quoted = true;
        pos = end + 3;
      } else if (char === escape) {
        if (next === "\n") {
          pos += 2;
        } else if (text.startsWith("\r\n", pos + 1)) {
          pos += 3;
        } else {
          current().quoted = true;
          word.text += next ?? "";
          pos += 2;
        }
      } else if (char === "'") {
        readSingle(current(), false);
      } else if (char === '"') {
        readDouble(current(), command.subs);
      } else if (char === "$") {
        if (next === "'" && !powershell) {
          pos += 1;
          readSingle(current(), true);
        } else {
          readDollar(current(), command.subs);
        }
      } else if (char === "`") {
        readBackticks(current(), command.subs);
      } else if (char === "<" || char === ">") {
        if (word && !word.quoted && /^(?:\d+|\*)$/.test(word.text)) {
          word = null; // the file descriptor of "2>"
        }
        endWord();
        if (next === "(" && !powershell) {
          pos += 2;
          command.subs.push(readList(")"));
          current().dynamic = true;
          word.text = "<()";
        } else if (text.startsWith("<<<", pos)) {
          pos += 3;
          skipNext = true;
        } else if (char === "<" && next === "<") {
          pos += 2;
          const dash = text[pos] === "-";
          if (dash) {
            pos += 1;
          }
          HEREDOC_WORD.lastIndex = pos;
          const match = HEREDOC_WORD.exec(text);
          if (match) {
            pos = HEREDOC_WORD.lastIndex;
            heredocs.push({ word: match[1] ?? match[2] ?? match[3], dash });
          }
        } else {
          REDIRECTION.lastIndex = pos;
          pos += REDIRECTION.exec(text)[0].length;
          skipNext = true;
        }
      } else if (char === "&" && next === ">") {
        endWord();
        pos += 1;
      } else if (char === "&" || char === "|") {
        const double = next === char;
        if (double) {
          endPipeline();
          continues = true;
        } else if (char === "|") {
          endCommand();
          pipeline.piped = true;
          continues = true;
        } else {
          endChain(true);
        }
        pos += double || (char === "|" && next === "&") ? 2 : 1;
      } else if (char === ";") {
        endChain(false);
        pos += 1;
      } else if (char === "(") {
        endCommand();
        pos += 1;
        pipeline.elements.push({ group: readList(")") });
        continues = false;
      } else if (char === ")") {
        // Not the end of a group: the pattern of a "case".
        endChain(false);
        pos += 1;
      } else if (
        powershell &&
        (char === "{" || char === "}") &&
        word === null &&
        (next === undefined || /[\s;)]/.test(next))
      ) {
        endChain(false);
        pos += 1;
      } else {
        if (char === "~" && word === null) {
          current().tilde = true;
        }
        if ("*?[".includes(char)) {
          current().glob = true;
        }
        current().text += char;
        pos += 1;
      }
    }
    if (close !== null) {
      throw new Unreadable();
    }
    endChain(false);
    return list;
  };

  return readList(null);
};

const KEYWORDS = ["if", "then", "else", "elif", "while", "until", "do", "{", "!"];
const ASSIGNMENT = /^[A-Za-z_]\w*\+?=/;
const GIT_LOCATION = /^(?:\$env:)?GIT_(?:DIR|WORK_TREE)(?:=|$)/;
const GIT_VALUE_OPTIONS = ["-c", "--namespace", "--config-env", "--attr-source"];
const CD_COMMANDS = ["cd", "set-location", "sl"];
const STACK_COMMANDS = ["pushd", "popd", "push-location", "pop-location"];
const CD_OPTIONS = ["--", "-l", "-p", "-path", "-literalpath"];

const isDirectory = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

// The directory a word names, from another one; null when it is not known.
const directoryOf = (word, from) => {
  if (word.dynamic || word.glob) {
    return null;
  }
  let path = word.text;
  if (word.tilde) {
    if (!/^~(?:[\\/]|$)/.test(path)) {
      return null;
    }
    path = homedir() + path.slice(1);
  }
  if (from === null && !isAbsolute(path)) {
    return null;
  }
  const target = resolve(from ?? "/", path);
  return isDirectory(target) ? target : null;
};

// Removes what may come before the command name: keywords, assignments and
// wrappers such as "env" or "timeout 60". moved is true when one of them sets
// where git works.
const stripPrefix = (words) => {
  let index = 0;
  let moved = false;
  const text = () => words[index]?.text;
  const skipOptions = (withValue) => {
    while (text()?.startsWith("-")) {
      index += withValue.includes(text()) ? 2 : 1;
    }
  };
  while (index < words.length) {
    const name = text();
    if (ASSIGNMENT.test(name)) {
      moved ||= GIT_LOCATION.test(name);
      index += 1;
    } else if (KEYWORDS.includes(name) || name === "nohup") {
      index += 1;
    } else if (name === "time") {
      index += 1;
      skipOptions([]);
    } else if (name === "command") {
      index += 1;
      if (/^-[vV]$/.test(text() ?? "")) {
        return { rest: [], moved }; // only asks where a command is
      }
      skipOptions([]);
    } else if (name === "env") {
      index += 1;
      moved ||= /^(?:-C|--chdir)/.test(text() ?? "");
      skipOptions(["-u", "--unset", "-C", "--chdir"]);
    } else if (name === "timeout") {
      index += 1;
      skipOptions(["-k", "--kill-after", "-s", "--signal"]);
      index += 1; // the duration
    } else {
      break;
    }
  }
  return { rest: words.slice(index), moved };
};

// Splits "git [global options] <subcommand> [args]".
const readGit = (words, from) => {
  let dir = from;
  let index = 1;
  while (words[index]?.text.startsWith("-")) {
    const option = words[index].text;
    if (option === "-C") {
      dir = words[index + 1] ? directoryOf(words[index + 1], dir) : null;
      index += 2;
    } else if (/^--(?:git-dir|work-tree)(?:=|$)/.test(option)) {
      return {
        ...readGit(
          [words[0], ...words.slice(index + (option.includes("=") ? 1 : 2))],
          null
        ),
        dir: null,
      };
    } else {
      index += GIT_VALUE_OPTIONS.includes(option) ? 2 : 1;
    }
  }
  return { dir, subcommand: words[index]?.text, args: words.slice(index + 1) };
};

const changesBranch = (subcommand, args) =>
  subcommand === "checkout" ||
  subcommand === "switch" ||
  (subcommand === "branch" &&
    args.some(({ text }) => ["-m", "-M", "--move"].includes(text)));

// Finds every "git push" of a command, in order. Returns null when the command
// cannot be read. Each push is { dir, branchKnown, args }: dir is null when the
// directory is not known; branchKnown is false when something before the push
// may change the current branch; args are the words after "push".
export const findPushes = (command, cwd, { powershell = false } = {}) => {
  let list;
  try {
    list = parse(command, powershell);
  } catch (error) {
    if (error instanceof Unreadable) {
      return null;
    }
    throw error;
  }
  const pushes = [];
  let branchKnown = true;

  const changeDirectory = (args, state) => {
    const targets = args.filter(
      ({ text }) => !CD_OPTIONS.includes(text.toLowerCase())
    );
    if (targets.length === 0) {
      state.dir = homedir();
    } else if (targets.length === 1 && targets[0].text !== "-") {
      state.dir = directoryOf(targets[0], state.dir);
    } else {
      state.dir = null;
    }
  };

  const runCommand = ({ words }, state) => {
    const { rest, moved } = stripPrefix(words);
    if (rest.length === 0) {
      state.moved ||= moved;
      return;
    }
    const name = rest[0].text;
    const args = rest.slice(1);
    const lower = name.toLowerCase();
    if (CD_COMMANDS.includes(lower)) {
      changeDirectory(args, state);
    } else if (STACK_COMMANDS.includes(lower)) {
      state.dir = null;
    } else if (name === "export" || name.startsWith("$env:")) {
      state.moved ||= rest.some(({ text }) => GIT_LOCATION.test(text));
    } else if (
      name === "gh" &&
      args[0]?.text === "pr" &&
      args[1]?.text === "checkout"
    ) {
      branchKnown = false;
    } else if (/^(?:.*[\\/])?git(?:\.exe)?$/.test(name)) {
      const git = readGit(rest, state.dir);
      if (git.subcommand === "push") {
        const dir = moved || state.moved ? null : git.dir;
        pushes.push({ dir, branchKnown, args: git.args });
      } else if (changesBranch(git.subcommand, git.args)) {
        branchKnown = false;
      }
    }
  };

  // Groups, substitutions, the parts of a pipe and what goes to the background
  // run in their own shell: their "cd" does not reach what comes after.
  const runList = (chains, state) => {
    for (const { pipelines, background } of chains) {
      const own = background ? { ...state } : state;
      for (const { elements, piped } of pipelines) {
        for (const element of elements) {
          const scope = piped ? { ...own } : own;
          if (element.group) {
            runList(element.group, { ...scope });
          } else {
            for (const sub of element.subs) {
              runList(sub, { ...scope });
            }
            runCommand(element, scope);
          }
        }
      }
    }
  };

  runList(list, { dir: isDirectory(cwd) ? resolve(cwd) : null, moved: false });
  return pushes;
};
