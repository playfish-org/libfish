// crates/libfish-model/src/acting.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// How an app in front of Blofish, holding a service key, says which person a call is for.

//! Service keys: Playfish calls Blofish for the people signed in to Playfish. A service key may
//! call any route, but only for a person it names in these headers; Blofish ties each Playfish
//! account to a Blofish user of its own (matched by username the first time) and checks that
//! person's role, not the key's. Without the headers a service key only reads the library, as a
//! read key does.

use serde::{Deserialize, Serialize};

/// The person's account id in the app in front (Playfish's account id).
pub const ACTING_USER: &str = "x-acting-user";
/// Their username there, percent-encoded ([`encode_name`]).
pub const ACTING_USERNAME: &str = "x-acting-username";
/// Their role there: "admin" or "user".
pub const ACTING_ROLE: &str = "x-acting-role";

/// What an API key is, as Blofish's `GET /key` answers.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeyInfo {
    /// "read" (reads the library) or "service" (acts for people).
    pub kind: String,
    pub name: String,
}

/// A name as a header value: everything but letters, digits and `-._~` percent-encoded (UTF-8).
pub fn encode_name(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    for b in name.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// The name [`encode_name`] made (None: not one it could have made).
pub fn decode_name(value: &str) -> Option<String> {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = value.get(i + 1..i + 3)?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_as_headers() {
        for name in ["michael", "Anna Lisa", "Åsa", "o'brien", "日本", "a%b"] {
            let e = encode_name(name);
            assert!(e.bytes().all(|b| b.is_ascii_graphic()), "{e}");
            assert_eq!(decode_name(&e).as_deref(), Some(name));
        }
        assert_eq!(encode_name("Anna Lisa"), "Anna%20Lisa");
        assert_eq!(decode_name("%2"), None);
        assert_eq!(decode_name("%zz"), None);
        assert_eq!(decode_name("%FF"), None);
    }
}
