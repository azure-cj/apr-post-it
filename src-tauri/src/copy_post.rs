//! `copy_post`: the posting text and the flyer onto the clipboard together, so
//! Post now is one Copy and one Ctrl+V.
//!
//! The clipboard plugin (arboard) replaces whatever is on the clipboard each
//! time it writes, so text then image leaves only the image. Windows lets one
//! opening of the clipboard hold several formats: the text as Unicode, and the
//! picture as a device-independent bitmap (what most programs read) and as
//! "PNG" (what browsers prefer). Each program takes the formats it knows.

use image::{ExtendedColorType, ImageEncoder, codecs::png::PngEncoder};

use crate::copy_photo::Pixels;

/// The picture as a PNG, from the scaled pixels.
pub(crate) fn png_of(pixels: &Pixels) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    PngEncoder::new(&mut out)
        .write_image(&pixels.rgba, pixels.width, pixels.height, ExtendedColorType::Rgba8)
        .map_err(|e| format!("the picture could not be made a PNG: {e}"))?;
    Ok(out)
}

/// The picture as a CF_DIB: a 40-byte BITMAPINFOHEADER, then the rows bottom
/// up, each pixel blue, green, red and a byte the format ignores.
pub(crate) fn dib_of(pixels: &Pixels) -> Vec<u8> {
    let (w, h) = (pixels.width as usize, pixels.height as usize);
    let mut out = Vec::with_capacity(40 + w * h * 4);
    out.extend_from_slice(&40u32.to_le_bytes()); // biSize
    out.extend_from_slice(&(pixels.width as i32).to_le_bytes()); // biWidth
    out.extend_from_slice(&(pixels.height as i32).to_le_bytes()); // biHeight: positive, bottom up
    out.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
    out.extend_from_slice(&32u16.to_le_bytes()); // biBitCount
    out.extend_from_slice(&0u32.to_le_bytes()); // biCompression: BI_RGB
    out.extend_from_slice(&((w * h * 4) as u32).to_le_bytes()); // biSizeImage
    out.extend_from_slice(&2835i32.to_le_bytes()); // 72 dpi across
    out.extend_from_slice(&2835i32.to_le_bytes()); // and down
    out.extend_from_slice(&0u32.to_le_bytes()); // biClrUsed
    out.extend_from_slice(&0u32.to_le_bytes()); // biClrImportant
    for row in (0..h).rev() {
        for px in pixels.rgba[row * w * 4..(row + 1) * w * 4].chunks_exact(4) {
            out.extend_from_slice(&[px[2], px[1], px[0], 255]);
        }
    }
    out
}

/// Empties the clipboard and puts the text, the bitmap and the PNG on it in one go.
#[cfg(windows)]
pub(crate) fn put(text: &str, dib: &[u8], png: &[u8]) -> Result<(), String> {
    use clipboard_win::{Clipboard, formats, options::NoClear, raw};
    let said = |e: clipboard_win::ErrorCode| e.to_string();
    let _open = Clipboard::new_attempts(10).map_err(said)?;
    raw::empty().map_err(said)?;
    raw::set_string_with(text, NoClear).map_err(said)?;
    raw::set_without_clear(formats::CF_DIB, dib).map_err(said)?;
    if let Some(format) = raw::register_format("PNG") {
        raw::set_without_clear(format.get(), png).map_err(said)?;
    }
    Ok(())
}

#[cfg(not(windows))]
pub(crate) fn put(_text: &str, _dib: &[u8], _png: &[u8]) -> Result<(), String> {
    Err("copying the text and the flyer together works on Windows only".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 2 × 2: red, green on top; blue, white below.
    fn square() -> Pixels {
        Pixels {
            rgba: vec![255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255],
            width: 2,
            height: 2,
        }
    }

    #[test]
    fn the_bitmap_has_its_header_then_the_rows_bottom_up_in_bgr() {
        let dib = dib_of(&square());
        assert_eq!(dib.len(), 40 + 16);
        assert_eq!(&dib[0..4], &40u32.to_le_bytes());
        assert_eq!(&dib[4..8], &2i32.to_le_bytes());
        assert_eq!(&dib[8..12], &2i32.to_le_bytes());
        assert_eq!(&dib[14..16], &32u16.to_le_bytes());
        // The bottom row first: blue, then white.
        assert_eq!(&dib[40..48], &[255, 0, 0, 255, 255, 255, 255, 255]);
        // Then the top row: red, then green.
        assert_eq!(&dib[48..56], &[0, 0, 255, 255, 0, 255, 0, 255]);
    }

    #[test]
    fn the_png_is_a_png_of_the_same_size() {
        let png = png_of(&square()).unwrap();
        assert_eq!(&png[0..8], b"\x89PNG\r\n\x1a\n");
        assert_eq!(&png[16..20], &2u32.to_be_bytes());
        assert_eq!(&png[20..24], &2u32.to_be_bytes());
    }
}
