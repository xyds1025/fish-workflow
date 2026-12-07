<#
.SYNOPSIS
opencv-rust Windows 一键环境部署脚本
逻辑：先检查缓存目录是否存在文件，存在直接用；不存在才尝试联网下载；全程打印路径、链接日志
#>
$ErrorActionPreference = "Stop"

# ===================== 配置区 =====================
$OpenCvVer      = "4.10.0"
$LlvmVer        = "19.1.0"
$OpenCvExeName  = "opencv-$OpenCvVer-windows.exe"
$LlvmArchiveName= "clang+llvm-$LlvmVer-x86_64-pc-windows-msvc.tar.xz"

$OpenCvUrl      = "https://mirror.ghproxy.com/https://github.com/opencv/opencv/releases/download/$OpenCvVer/$OpenCvExeName"
$LlvmUrl        = "https://mirror.ghproxy.com/https://github.com/llvm/llvm-project/releases/download/llvmorg-$LlvmVer/$LlvmArchiveName"

$ProjectRoot    = $PSScriptRoot
$OpenCvRoot     = Join-Path $ProjectRoot "opencv"
$LlvmRoot       = Join-Path $ProjectRoot "llvm"
$CacheDir       = Join-Path $ProjectRoot "cache"
# ==================================================

$OpenCvLocalFile  = Join-Path $CacheDir $OpenCvExeName
$LlvmLocalFile    = Join-Path $CacheDir $LlvmArchiveName

function Test-HaveClang {
    try {
        $null = & clang --version 2>&1
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    }
}
function Test-HaveOpenCV {
    $inc = Join-Path $OpenCvRoot "build\include\opencv2"
    $lib16 = Join-Path $OpenCvRoot "build\x64\vc16\lib"
    $lib15 = Join-Path $OpenCvRoot "build\x64\vc15\lib"
    return (Test-Path $inc) -and ( (Test-Path $lib16) -or (Test-Path $lib15) )
}

Write-Host "`n===== opencv-rust 环境一键部署（先本地缓存，后联网下载） =====" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null
Write-Host "📂 缓存目录：$CacheDir`n" -ForegroundColor Gray

# 1. OpenCV 处理
Write-Host "[1/2] OpenCV $OpenCvVer" -ForegroundColor White
if (Test-HaveOpenCV) {
    Write-Host "✅ OpenCV 已存在，跳过安装" -ForegroundColor Green
} else {
    Write-Host "🔍 检查本地缓存文件：$OpenCvLocalFile"
    if (Test-Path $OpenCvLocalFile) {
        Write-Host "🟡 缓存命中，直接使用本地文件，跳过下载" -ForegroundColor Yellow
    } else {
        Write-Host "❕ 缓存未找到，准备联网下载"
        Write-Host "🔗 下载链接：$OpenCvUrl"
        Write-Host "🔽 正在下载 OpenCV..." -ForegroundColor Green
        Invoke-WebRequest -Uri $OpenCvUrl -OutFile $OpenCvLocalFile -UseBasicParsing
    }
    Write-Host "📦 静默解压 OpenCV 到 $OpenCvRoot"
    Start-Process -FilePath $OpenCvLocalFile -ArgumentList "/S", "/D=$OpenCvRoot" -Wait
    if (-not (Test-HaveOpenCV)) {
        Write-Error "OpenCV 解压校验失败！"
    }
    Write-Host "✅ OpenCV 就绪`n" -ForegroundColor Green
}

# 2. LLVM / libclang 处理
Write-Host "[2/2] LLVM $LlvmVer (bindgen/libclang)" -ForegroundColor White
if (Test-HaveClang) {
    Write-Host "✅ Clang/LLVM 已经可用，跳过`n" -ForegroundColor Green
} else {
    Write-Host "🔍 检查本地缓存文件：$LlvmLocalFile"
    if (Test-Path $LlvmLocalFile) {
        Write-Host "🟡 缓存命中，直接使用本地文件，跳过下载" -ForegroundColor Yellow
    } else {
        Write-Host "❕ 缓存未找到，准备联网下载"
        Write-Host "🔗 下载链接：$LlvmUrl"
        try {
            Write-Host "🔽 正在下载 LLVM(msvc)..." -ForegroundColor Green
            Invoke-WebRequest -Uri $LlvmUrl -OutFile $LlvmLocalFile -UseBasicParsing
        } catch {
            Write-Host "`n❌ 联网下载失败！" -ForegroundColor Red
            Write-Host "👉 请手动下载文件放到缓存目录"
            Write-Host "📂 目标存放路径：$LlvmLocalFile"
            Write-Host "🔗 迅雷下载链接：$LlvmUrl`n"
            throw "LLVM 下载失败，脚本终止"
        }
    }
    Write-Host "📦 解压 LLVM 到 $LlvmRoot"
    New-Item -ItemType Directory -Force -Path $LlvmRoot | Out-Null
    tar -xf $LlvmLocalFile -C $LlvmRoot
    $clangBin = Get-ChildItem -Path $LlvmRoot -Recurse -Filter "clang.exe" | Select-Object -First 1
    if (-not $clangBin) {
        Write-Error "解压后找不到 clang.exe，压缩包损坏或者版本不对"
    }
    $llvmBinDir = Split-Path $clangBin.FullName -Parent
    $env:PATH = "$llvmBinDir;$env:PATH"
    Write-Host "✅ LLVM 就绪 | BIN: $llvmBinDir`n" -ForegroundColor Green
}

# ========== opencv-rust 核心环境变量注入（当前会话） ==========
$env:OPENCV_INCLUDE_PATHS = Join-Path $OpenCvRoot "build\include"
$libPathVc16 = Join-Path $OpenCvRoot "build\x64\vc16\lib"
$libPathVc15 = Join-Path $OpenCvRoot "build\x64\vc15\lib"
if (Test-Path $libPathVc16) {
    $env:OPENCV_LINK_PATHS = $libPathVc16
} else {
    $env:OPENCV_LINK_PATHS = $libPathVc15
}
$dllPath = $env:OPENCV_LINK_PATHS -replace "\\lib$", "\bin"
$libFile = Get-ChildItem -Path $env:OPENCV_LINK_PATHS -Filter "opencv_world*.lib" | Select-Object -First 1
$env:OPENCV_LINK_LIBS = [System.IO.Path]::GetFileNameWithoutExtension($libFile.Name)
$env:PATH = "$dllPath;$env:PATH"

# LIBCLANG_PATH 给 bindgen
$clangBinFinal = (Get-Command clang).Source
$llvmBinFinal = Split-Path $clangBinFinal -Parent
$env:LIBCLANG_PATH = $llvmBinFinal

Write-Host "===== 环境变量注入完成（仅当前PowerShell窗口） =====" -ForegroundColor Cyan
Write-Host "OPENCV_INCLUDE_PATHS = $env:OPENCV_INCLUDE_PATHS"
Write-Host "OPENCV_LINK_PATHS    = $env:OPENCV_LINK_PATHS"
Write-Host "OPENCV_LINK_LIBS     = $env:OPENCV_LINK_LIBS"
Write-Host "LIBCLANG_PATH        = $env:LIBCLANG_PATH"

Write-Host "`n✅ 验证命令：" -ForegroundColor Green
Write-Host "clang --version"
Write-Host "cargo build"
Write-Host "`n⚠️ 注意：新开终端需要重新运行此脚本加载环境！`n" -ForegroundColor Yellow