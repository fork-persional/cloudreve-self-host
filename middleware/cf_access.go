package middleware

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/cloudreve/Cloudreve/v4/application/dependency"
	"github.com/cloudreve/Cloudreve/v4/inventory"
	"github.com/cloudreve/Cloudreve/v4/pkg/util"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

const cfAccessCertRefreshTTL = 6 * time.Hour

type jwksResponse struct {
	Keys []struct {
		Kid string `json:"kid"`
		Kty string `json:"kty"`
		N   string `json:"n"`
		E   string `json:"e"`
	} `json:"keys"`
}

type cfAccessClaims struct {
	Email string `json:"email"`
	jwt.RegisteredClaims
}

type cfAccessVerifier struct {
	teamDomain     string
	allowedAuds    map[string]struct{}
	allowedEmails  map[string]struct{}
	autoLoginEmail string
	client         *http.Client

	mu        sync.RWMutex
	keys      map[string]*rsa.PublicKey
	fetchedAt time.Time
}

var (
	cfVerifierOnce sync.Once
	cfVerifier     *cfAccessVerifier
)

func getCFAccessVerifier() *cfAccessVerifier {
	cfVerifierOnce.Do(func() {
		team := strings.TrimSpace(os.Getenv("CF_ACCESS_TEAM_DOMAIN"))
		audRaw := strings.TrimSpace(os.Getenv("CF_ACCESS_AUD"))
		if team == "" || audRaw == "" {
			return
		}
		team = strings.TrimPrefix(strings.TrimPrefix(team, "https://"), "http://")
		team = strings.TrimRight(team, "/")

		auds := make(map[string]struct{})
		for _, part := range strings.Split(audRaw, ",") {
			if v := strings.TrimSpace(part); v != "" {
				auds[v] = struct{}{}
			}
		}

		emails := make(map[string]struct{})
		for _, part := range strings.Split(os.Getenv("CF_ACCESS_ALLOW_EMAILS"), ",") {
			if v := strings.ToLower(strings.TrimSpace(part)); v != "" {
				emails[v] = struct{}{}
			}
		}

		autoEmail := strings.ToLower(strings.TrimSpace(os.Getenv("CF_ACCESS_AUTO_LOGIN_EMAIL")))
		if len(auds) == 0 {
			return
		}

		cfVerifier = &cfAccessVerifier{
			teamDomain:     team,
			allowedAuds:    auds,
			allowedEmails:  emails,
			autoLoginEmail: autoEmail,
			client:         &http.Client{Timeout: 10 * time.Second},
			keys:           make(map[string]*rsa.PublicKey),
		}
	})
	return cfVerifier
}

func tryCFAccessAutoLogin(c *gin.Context, dep dependency.Dep) {
	v := getCFAccessVerifier()
	if v == nil {
		return
	}

	tokenStr := strings.TrimSpace(c.GetHeader("Cf-Access-Jwt-Assertion"))
	if tokenStr == "" {
		if cookieVal, err := c.Cookie("CF_Authorization"); err == nil {
			tokenStr = strings.TrimSpace(cookieVal)
		}
	}
	if tokenStr == "" {
		return
	}

	email, ok := v.verifyToken(c.Request.Context(), tokenStr)
	if !ok {
		return
	}

	userClient := dep.UserClient()
	// Always map to the configured single owner account (or the verified email itself).
	targetEmail := v.autoLoginEmail
	if targetEmail == "" {
		targetEmail = email
	}
	if u, err := userClient.GetByEmail(c.Request.Context(), targetEmail); err == nil && u != nil && u.Status == "active" {
		util.WithValue(c, inventory.UserIDCtx{}, u.ID)
		return
	}
	if targetEmail != email {
		if u, err := userClient.GetByEmail(c.Request.Context(), email); err == nil && u != nil && u.Status == "active" {
			util.WithValue(c, inventory.UserIDCtx{}, u.ID)
		}
	}
}

func (v *cfAccessVerifier) verifyToken(ctx context.Context, tokenStr string) (string, bool) {
	claims := &cfAccessClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		kid, _ := t.Header["kid"].(string)
		if kid == "" {
			return nil, fmt.Errorf("missing kid")
		}
		return v.getKey(ctx, kid)
	})
	if err != nil || !token.Valid {
		return "", false
	}

	audMatch := false
	for _, a := range claims.Audience {
		if _, ok := v.allowedAuds[a]; ok {
			audMatch = true
			break
		}
	}
	if !audMatch {
		return "", false
	}

	email := strings.ToLower(strings.TrimSpace(claims.Email))
	if email == "" {
		return "", false
	}
	if len(v.allowedEmails) > 0 {
		if _, ok := v.allowedEmails[email]; !ok {
			return "", false
		}
	}

	return email, true
}

func (v *cfAccessVerifier) getKey(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.RLock()
	key, exists := v.keys[kid]
	fresh := time.Since(v.fetchedAt) < cfAccessCertRefreshTTL
	v.mu.RUnlock()

	if exists && fresh {
		return key, nil
	}

	if err := v.refreshKeys(ctx); err != nil {
		if exists {
			return key, nil
		}
		return nil, err
	}

	v.mu.RLock()
	key, exists = v.keys[kid]
	v.mu.RUnlock()
	if !exists {
		return nil, fmt.Errorf("unknown kid %q", kid)
	}
	return key, nil
}

func (v *cfAccessVerifier) refreshKeys(ctx context.Context) error {
	url := fmt.Sprintf("https://%s/cdn-cgi/access/certs", v.teamDomain)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("jwks fetch failed with status %d", resp.StatusCode)
	}

	var jwks jwksResponse
	if err := json.NewDecoder(resp.Body).Decode(&jwks); err != nil {
		return err
	}

	parsed := make(map[string]*rsa.PublicKey, len(jwks.Keys))
	for _, k := range jwks.Keys {
		if k.Kty != "RSA" || k.Kid == "" || k.N == "" || k.E == "" {
			continue
		}
		nBytes, err1 := base64.RawURLEncoding.DecodeString(k.N)
		eBytes, err2 := base64.RawURLEncoding.DecodeString(k.E)
		if err1 != nil || err2 != nil {
			continue
		}
		eVal := 0
		for _, b := range eBytes {
			eVal = (eVal << 8) | int(b)
		}
		parsed[k.Kid] = &rsa.PublicKey{
			N: new(big.Int).SetBytes(nBytes),
			E: eVal,
		}
	}

	v.mu.Lock()
	v.keys = parsed
	v.fetchedAt = time.Now()
	v.mu.Unlock()
	return nil
}
