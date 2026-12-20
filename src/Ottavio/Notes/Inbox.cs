namespace Ottavio.Notes;

/// <summary>Saves dictated notes into the vault's inbox/ folder.</summary>
sealed class Inbox(Settings settings, TimeProvider clock)
{
    const int MaxLength = 4000;
    const int TitleWords = 6;
    const int MaxTitleLength = 80;
    static readonly char[] NotInFileNames = [.. Path.GetInvalidFileNameChars(), '#', '[', ']'];

    /// <returns>The new file's name.</returns>
    public string Save(string text)
    {
        text = text.Trim();
        if (text.Length > MaxLength) text = text[..MaxLength];
        var now = clock.GetLocalNow();
        var title = string.Join(' ', string.Join(' ', text.Split(NotInFileNames))
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Take(TitleWords)).TrimEnd('.');
        if (title.Length > MaxTitleLength) title = title[..MaxTitleLength];

        var folder = Directory.CreateDirectory(Path.Combine(settings.ResolveNotesFolder(), "inbox")).FullName;
        var content = $"---\ntype: inbox\ndate: {now:yyyy-MM-dd}\nsource: ottavio\n---\n# {title}\n\n{text}\n";
        for (var copy = 1; ; copy++)
        {
            var name = $"{now:yyyy-MM-dd HHmm} {title}{(copy > 1 ? $" ({copy})" : "")}.md";
            try
            {
                // CreateNew never overwrites: two notes dictated in the same minute get numbered names
                using var file = new StreamWriter(new FileStream(Path.Combine(folder, name), FileMode.CreateNew));
                file.Write(content);
                return name;
            }
            catch (IOException) when (File.Exists(Path.Combine(folder, name))) { /* name taken: try the next one */ }
        }
    }
}
