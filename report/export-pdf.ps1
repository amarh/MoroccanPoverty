$ErrorActionPreference = 'Stop'
$directory = Join-Path (Split-Path $PSScriptRoot) 'docs/assets/reports'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    foreach ($file in Get-ChildItem -LiteralPath $directory -Filter '*.docx' -File) {
        $document = $word.Documents.Open($file.FullName, $false, $false, $false)
        try {
            $document.Repaginate()
            $null = $document.Fields.Update()
            $document.Repaginate()
            $null = $document.Fields.Update()
            $document.Save()
            $pdf = [IO.Path]::ChangeExtension($file.FullName, 'pdf')
            # Export heading bookmarks, document structure tags and hyperlinks.
            $document.ExportAsFixedFormat($pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 1, $true, $true, $false)
            Write-Output "$($file.Name): $($document.ComputeStatistics(2)) pages"
        }
        finally {
            $document.Close(0)
        }
    }
}
finally {
    $word.Quit()
}
