using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Parity.Cases;

namespace Parity.Tests;

public sealed class CaseFileLoaderTests : IDisposable
{
    private const string BuildFixture = "build one.chum";
    private const string CareerFixture = "карьера.chum";

    private readonly string _directory = Directory.CreateTempSubdirectory("parity-cases-").FullName;
    private readonly CaseFileLoader _loader = new(new ActionExpander(), new CharacterModeReader());

    public CaseFileLoaderTests()
    {
        File.WriteAllText(Path.Combine(_directory, BuildFixture), SampleProject.BuildCharacter);
        File.WriteAllText(Path.Combine(_directory, CareerFixture), SampleProject.CareerCharacter);
    }

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Fact]
    public void Includes_expand_in_order_and_optional_marks_the_tab_only()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["sequences"] = new JsonObject
        {
            ["tabs"] = new JsonArray(
                new JsonObject { ["type"] = "selectTab", ["name"] = "Spells", ["optional"] = true },
                Action("waitFor", "label", "Selected Spells"),
                Action("capture", "name", "spells")),
        };
        document["buildActions"] = new JsonArray(
            Action("capture", "name", "common"),
            Action("include", "name", "tabs"),
            Action("selectTab", "name", "Skills"));

        IReadOnlyList<ParityAction> actions = _loader.Load(Write(document)).Cases[0].Actions;

        Assert.Equal(
            [
                new CaptureAction("common"),
                new SelectTabAction("Spells", Optional: true),
                new WaitForAction("Selected Spells"),
                new CaptureAction("spells"),
                new SelectTabAction("Skills", Optional: false),
            ],
            actions);
        Assert.Equal([true, false, true, true, true], actions.Select(action => action.Required));
        Assert.Equal("selectTab:Spells", actions[1].Describe());
    }

    [Fact]
    public void Declared_mode_must_match_the_file()
    {
        string path = WriteCaseFile(Characters((BuildFixture, "career")));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(path));
        Assert.Contains("declared career but the file is in build mode", error.Message);
        Assert.StartsWith(path, error.Message);
    }

    [Fact]
    public void Unknown_property_fails_with_the_file_and_property()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["unexpected"] = true;
        string path = Write(document);

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(path));
        Assert.StartsWith(path, error.Message);
        Assert.Contains("unexpected", error.Message);
    }

    [Fact]
    public void Missing_required_property_fails_with_the_file_and_property()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document.Remove("careerActions");
        string path = Write(document);

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(path));
        Assert.StartsWith(path, error.Message);
        Assert.Contains("careerActions", error.Message);
    }

    [Fact]
    public void Unknown_action_type_fails()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(new JsonObject { ["type"] = "click" });

        Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
    }

    [Fact]
    public void Unknown_include_fails()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(Action("include", "name", "missing"));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("unknown sequence 'missing'", error.Message);
    }

    [Fact]
    public void Include_cycle_fails()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["sequences"] = new JsonObject
        {
            ["a"] = new JsonArray(Action("include", "name", "b")),
            ["b"] = new JsonArray(Action("include", "name", "a")),
        };
        document["buildActions"] = new JsonArray(Action("include", "name", "a"));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("includes itself (a -> b -> a)", error.Message);
    }

    [Fact]
    public void Action_fields_must_match_the_type()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(new JsonObject { ["type"] = "waitFor", ["name"] = "Skills" });

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("'waitFor' does not take 'name'", error.Message);
    }

    [Fact]
    public void Optional_is_only_allowed_on_select_tab()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(new JsonObject { ["type"] = "capture", ["name"] = "a", ["optional"] = true });

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("'capture' does not take 'optional'", error.Message);
    }

    [Fact]
    public void Rich_actions_map_with_their_fields_and_descriptions()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(
            new JsonObject { ["type"] = "setValue", ["control"] = "txtCharacterName", ["value"] = "" },
            new JsonObject { ["type"] = "click", ["control"] = "cmdAddGear" },
            new JsonObject { ["type"] = "selectItem", ["control"] = "lstGear", ["item"] = "Commlink" },
            new JsonObject { ["type"] = "contextMenu", ["control"] = "treGear", ["item"] = "Add as Plugin" },
            new JsonObject { ["type"] = "answerMessageBox", ["button"] = "Yes" },
            new JsonObject { ["type"] = "answerMessageBox", ["button"] = "OK" },
            new JsonObject { ["type"] = "saveReload" });

        IReadOnlyList<ParityAction> actions = _loader.Load(Write(document)).Cases[0].Actions;

        Assert.Equal(
            [
                new SetValueAction("txtCharacterName", ""),
                new ClickAction("cmdAddGear"),
                new SelectItemAction("lstGear", "Commlink"),
                new ContextMenuAction("treGear", "Add as Plugin"),
                new AnswerMessageBoxAction(MessageBoxButtonRole.Yes),
                new AnswerMessageBoxAction(MessageBoxButtonRole.OK),
                new SaveReloadAction(),
            ],
            actions);
        Assert.Equal(
            ["setValue:txtCharacterName=", "click:cmdAddGear", "selectItem:lstGear=Commlink", "contextMenu:treGear=Add as Plugin", "answerMessageBox:Yes", "answerMessageBox:OK", "saveReload"],
            actions.Select(action => action.Describe()));
        Assert.All(actions, action => Assert.True(action.Required));
    }

    [Theory]
    [InlineData("""{ "type": "setValue", "control": "a" }""", "'setValue' requires 'value'")]
    [InlineData("""{ "type": "setValue", "value": "a" }""", "'setValue' requires 'control'")]
    [InlineData("""{ "type": "click", "control": "a", "item": "b" }""", "'click' does not take 'item'")]
    [InlineData("""{ "type": "click", "name": "a" }""", "'click' does not take 'name'")]
    [InlineData("""{ "type": "selectItem", "control": "a" }""", "'selectItem' requires 'item'")]
    [InlineData("""{ "type": "contextMenu", "item": "a" }""", "'contextMenu' requires 'control'")]
    [InlineData("""{ "type": "contextMenu", "control": "a", "item": "b", "value": "c" }""", "'contextMenu' does not take 'value'")]
    [InlineData("""{ "type": "saveReload", "control": "a" }""", "'saveReload' does not take 'control'")]
    [InlineData("""{ "type": "saveReload", "optional": true }""", "'saveReload' does not take 'optional'")]
    [InlineData("""{ "type": "capture", "name": "a", "control": "b" }""", "'capture' does not take 'control'")]
    [InlineData("""{ "type": "answerMessageBox" }""", "'answerMessageBox' requires 'button'")]
    [InlineData("""{ "type": "answerMessageBox", "button": "Yes", "control": "a" }""", "'answerMessageBox' does not take 'control'")]
    [InlineData("""{ "type": "click", "control": "a", "button": "OK" }""", "'click' does not take 'button'")]
    public void Rich_action_fields_must_match_the_type(string action, string message)
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(JsonNode.Parse(action));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains($"buildActions[0]: {message}", error.Message);
    }

    [Fact]
    public void A_message_box_button_that_is_no_role_fails_with_the_file()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(new JsonObject { ["type"] = "answerMessageBox", ["button"] = "Maybe" });

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("invalid case file", error.Message);
    }

    [Fact]
    public void Duplicate_capture_names_fail()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["buildActions"] = new JsonArray(Action("capture", "name", "same"), Action("capture", "name", "same"));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("capture name 'same' is used twice", error.Message);
    }

    [Fact]
    public void Missing_fixture_fails()
    {
        string path = Write(MinimalCaseFile(new JsonArray(new JsonObject { ["path"] = "nowhere.chum", ["mode"] = "build" })));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(path));
        Assert.Contains("fixture 'nowhere.chum' does not exist", error.Message);
    }

    [Fact]
    public void Same_fixture_twice_fails()
    {
        string path = WriteCaseFile(Characters((BuildFixture, "build"), (BuildFixture, "build")));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(path));
        Assert.Contains("case name 'build-build one'", error.Message);
    }

    [Fact]
    public void Unreadable_fixture_fails_as_a_case_file_error()
    {
        string fixture = Path.Combine(_directory, BuildFixture);
        string path = Write(MinimalCaseFile(new JsonArray(new JsonObject { ["path"] = fixture, ["mode"] = "build" })));
        using FileStream locked = new(fixture, FileMode.Open, FileAccess.Read, FileShare.None);

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(path));
        Assert.Contains("not a readable character file", error.Message);
    }

    [Fact]
    public void Entry_with_a_scenario_runs_its_own_actions_under_its_own_name()
    {
        JsonArray characters = Characters((BuildFixture, "build"), (BuildFixture, "build"));
        characters[1]!["scenario"] = "improvements";
        characters[1]!["actions"] = new JsonArray(Action("selectTab", "name", "Improvements"), Action("capture", "name", "improvements"));
        CaseSuite suite = _loader.Load(WriteCaseFile(characters));

        Assert.Equal(["build-build one", "build-build one@improvements"], suite.Cases.Select(item => item.Name));
        Assert.Equal([new CaptureAction("common")], suite.Cases[0].Actions);
        Assert.Equal([new SelectTabAction("Improvements", Optional: false), new CaptureAction("improvements")], suite.Cases[1].Actions);
        Assert.Equal(BuildFixture, suite.Cases[1].CharacterFile);
    }

    [Fact]
    public void Entry_actions_expand_sequences_and_name_their_location()
    {
        JsonObject document = MinimalCaseFile(Characters((BuildFixture, "build")));
        document["sequences"] = new JsonObject { ["skills"] = new JsonArray(Action("selectTab", "name", "Skills")) };
        JsonNode entry = ((JsonArray)document["characters"]!)[0]!;
        entry["scenario"] = "skills";
        entry["actions"] = new JsonArray(Action("include", "name", "skills"), Action("waitFor", "name", "x"));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(Write(document)));
        Assert.Contains("characters[0].actions[1]: 'waitFor' does not take 'name'", error.Message);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public void Scenario_and_actions_come_together(bool scenario, bool actions)
    {
        JsonArray characters = Characters((BuildFixture, "build"));
        if (scenario) characters[0]!["scenario"] = "alone";
        if (actions) characters[0]!["actions"] = new JsonArray(Action("capture", "name", "common"));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(WriteCaseFile(characters)));
        Assert.Contains("characters[0]: 'scenario' and 'actions' are given together or not at all", error.Message);
    }

    [Fact]
    public void Scenario_name_must_be_lower_case_letters_digits_and_dashes()
    {
        JsonArray characters = Characters((BuildFixture, "build"));
        characters[0]!["scenario"] = "Upper Case";
        characters[0]!["actions"] = new JsonArray(Action("capture", "name", "common"));

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(WriteCaseFile(characters)));
        Assert.Contains("scenario 'Upper Case'", error.Message);

        JsonArray trailing = Characters((BuildFixture, "build"));
        trailing[0]!["scenario"] = "calendar\n";
        trailing[0]!["actions"] = new JsonArray(Action("capture", "name", "common"));
        Assert.Contains("scenario 'calendar\n'", Assert.Throws<CaseFileException>(() => _loader.Load(WriteCaseFile(trailing))).Message);
    }

    [Fact]
    public void Scenario_with_no_action_fails()
    {
        JsonArray characters = Characters((BuildFixture, "build"));
        characters[0]!["scenario"] = "empty";
        characters[0]!["actions"] = new JsonArray();

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(WriteCaseFile(characters)));
        Assert.Contains("characters[0]: 'actions' holds no action", error.Message);
    }

    [Theory]
    [InlineData("pets", true)]
    [InlineData("0-day", true)]
    [InlineData("a", true)]
    [InlineData("-pets", false)]
    [InlineData("Pets", false)]
    [InlineData("pets_2", false)]
    [InlineData("pets\n", false)]
    [InlineData("", false)]
    public void Scenario_names_are_accepted_as_the_schema_pattern_says(string scenario, bool accepted)
    {
        string pattern = JsonNode.Parse(File.ReadAllText(Path.Combine(RepositoryPaths.Contracts, "schemas", "parity-cases.schema.json")))!
            ["definitions"]!["CharacterEntry"]!["properties"]!["scenario"]!["pattern"]!.GetValue<string>();
        Assert.Equal(accepted, new Regex(pattern.Replace("$", "\\z", StringComparison.Ordinal), RegexOptions.CultureInvariant).IsMatch(scenario));

        JsonArray characters = Characters((BuildFixture, "build"));
        characters[0]!["scenario"] = scenario;
        characters[0]!["actions"] = new JsonArray(Action("capture", "name", "common"));
        if (accepted)
        {
            Assert.Equal($"build-build one@{scenario}", _loader.Load(WriteCaseFile(characters)).Cases.Single().Name);
        }
        else
        {
            Assert.Throws<CaseFileException>(() => _loader.Load(WriteCaseFile(characters)));
        }
    }

    [Fact]
    public void Two_entries_with_one_scenario_name_fail()
    {
        JsonArray characters = Characters((BuildFixture, "build"), (BuildFixture, "build"));
        foreach (JsonNode? entry in characters)
        {
            entry!["scenario"] = "same";
            entry["actions"] = new JsonArray(Action("capture", "name", "common"));
        }

        CaseFileException error = Assert.Throws<CaseFileException>(() => _loader.Load(WriteCaseFile(characters)));
        Assert.Contains("case name 'build-build one@same'", error.Message);
    }

    [Fact]
    public void Career_fixture_is_detected_as_career()
    {
        CharacterMode mode = new CharacterModeReader().Read(Path.Combine(_directory, CareerFixture));

        Assert.Equal(CharacterMode.Career, mode);
    }

    private JsonArray Characters(params (string File, string Mode)[] entries) =>
        new(entries.Select(entry => (JsonNode)new JsonObject
        {
            ["path"] = Path.Combine(_directory, entry.File),
            ["mode"] = entry.Mode,
        }).ToArray());

    private static JsonObject Action(string type, string field, string value) => new() { ["type"] = type, [field] = value };

    private static JsonObject MinimalCaseFile(JsonArray characters) => new()
    {
        ["startupDelaySeconds"] = 0,
        ["settleMilliseconds"] = 0,
        ["sequences"] = new JsonObject(),
        ["buildActions"] = new JsonArray(Action("capture", "name", "common")),
        ["careerActions"] = new JsonArray(Action("capture", "name", "common")),
        ["characters"] = characters,
    };

    private string WriteCaseFile(JsonArray characters) => Write(MinimalCaseFile(characters));

    private string Write(JsonObject document)
    {
        string path = Path.Combine(_directory, $"{Guid.NewGuid():N}.json");
        File.WriteAllText(path, document.ToJsonString());
        return path;
    }
}
